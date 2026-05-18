#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import axios from "axios";
import * as cheerio from "cheerio";
import { parseStringPromise } from "xml2js";

// 创建 MCP 服务器
const server = new Server(
  {
    name: "volcano-monitor",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// ========== 数据源抓取模块 ==========

/**
 * 从 Smithsonian 全球火山计划获取最新活动
 */
async function fetchSmithsonianVolcanoes() {
  const alerts = [];
  try {
    const response = await axios.get(
      "https://volcano.si.edu/reports_weekly.cfm",
      {
        timeout: 15000,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; VolcanoMonitor/1.0; +https://github.com/volcano-monitor)",
        },
      }
    );

    const $ = cheerio.load(response.data);

    // 解析周报中的火山活动
    $(".report-volcano, .volcano-report, table tr").each((i, el) => {
      const text = $(el).text().trim();
      const volcanoName =
        $(el).find("a").first().text().trim() ||
        $(el).find("td").first().text().trim();
      const country =
        $(el).find(".country, td:nth-child(2)").text().trim() || "";

      if (volcanoName && volcanoName.length > 2 && volcanoName.length < 100) {
        // 检查是否有活动关键词
        const activityKeywords = [
          "eruption",
          "explosion",
          "ash",
          "lava",
          "seismic",
          "elevated",
          "activity",
          "alert",
        ];
        const hasActivity = activityKeywords.some((keyword) =>
          text.toLowerCase().includes(keyword)
        );

        if (hasActivity) {
          alerts.push({
            source: "Smithsonian GVP (全球火山计划)",
            volcano: volcanoName,
            country: country,
            status: "活跃",
            details: text.substring(0, 300),
            url: "https://volcano.si.edu/reports_weekly.cfm",
          });
        }
      }
    });
  } catch (error) {
    console.error("Smithsonian fetch error:", error.message);
  }
  return alerts;
}

/**
 * 从日本气象厅获取火山警报
 */
async function fetchJMAVolcanoes() {
  const alerts = [];
  try {
    // JMA 火山信息 API
    const response = await axios.get(
      "https://www.jma.go.jp/bosai/volcano/data/vinfo.json",
      {
        timeout: 15000,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)",
        },
      }
    );

    const data = response.data;
    if (data && Array.isArray(data)) {
      for (const volcano of data) {
        if (volcano.alertLevel && volcano.alertLevel >= 2) {
          alerts.push({
            source: "JMA 日本气象厅",
            volcano: volcano.volcanoName || volcano.name || "未知火山",
            country: "日本",
            status: `警戒级别 ${volcano.alertLevel}`,
            alertLevel: volcano.alertLevel,
            details: volcano.text || volcano.remarks || "无详细信息",
            url: "https://www.jma.go.jp/bosai/map.html#contents=volcano",
          });
        }
      }
    }
  } catch (error) {
    console.error("JMA fetch error:", error.message);
    // 尝试备用方法：解析 HTML
    try {
      const htmlResponse = await axios.get(
        "https://www.data.jma.go.jp/svd/vois/data/tokyo/STOCK/activity_info/activity_info_en.html",
        { timeout: 15000 }
      );
      const $ = cheerio.load(htmlResponse.data);
      $("table tr").each((i, el) => {
        const cells = $(el).find("td");
        if (cells.length >= 3) {
          const volcanoName = $(cells[0]).text().trim();
          const level = $(cells[1]).text().trim();
          const remarks = $(cells[2]).text().trim();

          if (volcanoName && level && parseInt(level) >= 2) {
            alerts.push({
              source: "JMA 日本气象厅",
              volcano: volcanoName,
              country: "日本",
              status: `警戒级别 ${level}`,
              alertLevel: parseInt(level),
              details: remarks,
              url: "https://www.jma.go.jp/bosai/map.html#contents=volcano",
            });
          }
        }
      });
    } catch (e) {
      console.error("JMA HTML fallback error:", e.message);
    }
  }
  return alerts;
}

/**
 * 从印尼 PVMBG / Magma Indonesia 获取火山警报
 */
async function fetchIndonesiaVolcanoes() {
  const alerts = [];
  try {
    // 尝试获取 VONA (Volcano Observatory Notice for Aviation)
    const response = await axios.get("https://magma.vsi.esdm.go.id/api/vona", {
      timeout: 15000,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)",
        Accept: "application/json",
      },
    });

    const data = response.data;
    if (data && data.data && Array.isArray(data.data)) {
      const today = new Date().toISOString().split("T")[0];
      for (const vona of data.data.slice(0, 20)) {
        // 最近20条
        const issuedDate = vona.issued
          ? vona.issued.split(" ")[0]
          : vona.date || "";
        alerts.push({
          source: "Magma Indonesia (PVMBG)",
          volcano: vona.volcano || vona.ga_nama_gapi || "未知火山",
          country: "印度尼西亚",
          status: vona.aviation_color || vona.color_code || "UNKNOWN",
          details:
            vona.remarks || vona.volcanic_activity || vona.hazards || "无详情",
          issuedDate: issuedDate,
          url: "https://magma.vsi.esdm.go.id/",
        });
      }
    }
  } catch (error) {
    console.error("Indonesia Magma fetch error:", error.message);
  }
  return alerts;
}

/**
 * 从菲律宾 PHIVOLCS 获取火山警报
 */
async function fetchPhilippinesVolcanoes() {
  const alerts = [];
  try {
    const response = await axios.get(
      "https://www.phivolcs.dost.gov.ph/index.php/volcano-hazard/volcano-bulletin2",
      {
        timeout: 15000,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)",
        },
      }
    );

    const $ = cheerio.load(response.data);

    // 解析火山公告
    $(".itemContainer, .items-row, article").each((i, el) => {
      const title = $(el).find("h2, .item-title, a").first().text().trim();
      const content = $(el).find("p, .item-content").text().trim();
      const dateText = $(el).find(".date, time, .createdate").text().trim();

      if (
        title &&
        (title.toLowerCase().includes("volcano") ||
          title.toLowerCase().includes("bulletin"))
      ) {
        // 提取火山名称
        const volcanoMatch = title.match(
          /(Taal|Mayon|Kanlaon|Pinatubo|Bulusan|Hibok-Hibok)/i
        );
        const volcanoName = volcanoMatch ? volcanoMatch[1] : "菲律宾火山";

        // 提取警戒级别
        const levelMatch = content.match(/Alert Level\s*(\d)/i);
        const alertLevel = levelMatch ? parseInt(levelMatch[1]) : null;

        alerts.push({
          source: "PHIVOLCS 菲律宾火山地震研究所",
          volcano: volcanoName,
          country: "菲律宾",
          status: alertLevel ? `警戒级别 ${alertLevel}` : "活跃监测中",
          alertLevel: alertLevel,
          details: content.substring(0, 300) || title,
          date: dateText,
          url: "https://www.phivolcs.dost.gov.ph/",
        });
      }
    });
  } catch (error) {
    console.error("PHIVOLCS fetch error:", error.message);
  }
  return alerts;
}

/**
 * 从 USGS 获取美国火山警报
 */
async function fetchUSGSVolcanoes() {
  const alerts = [];
  try {
    // USGS Volcano Hazards Program RSS/API
    const response = await axios.get(
      "https://www.usgs.gov/volcanoes/feed/atom/vhpcaprss",
      {
        timeout: 15000,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)",
        },
      }
    );

    // 尝试解析 XML
    const result = await parseStringPromise(response.data, {
      explicitArray: false,
    });

    if (result && result.feed && result.feed.entry) {
      const entries = Array.isArray(result.feed.entry)
        ? result.feed.entry
        : [result.feed.entry];

      for (const entry of entries) {
        const title = entry.title?._ || entry.title || "";
        const summary = entry.summary?._ || entry.summary || "";
        const updated = entry.updated || "";

        if (
          title.toLowerCase().includes("alert") ||
          title.toLowerCase().includes("warning") ||
          title.toLowerCase().includes("watch")
        ) {
          alerts.push({
            source: "USGS 美国地质调查局",
            volcano: title.split(":")[0].trim() || "美国火山",
            country: "美国",
            status: "告警",
            details: summary.substring(0, 300),
            date: updated,
            url: "https://www.usgs.gov/programs/VHP",
          });
        }
      }
    }
  } catch (error) {
    console.error("USGS fetch error:", error.message);
  }

  // 备用：直接抓取 USGS 火山警报页面
  try {
    const htmlResponse = await axios.get(
      "https://www.usgs.gov/programs/VHP/volcano-updates",
      {
        timeout: 15000,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)",
        },
      }
    );

    const $ = cheerio.load(htmlResponse.data);

    $(".view-content .views-row, .volcano-update").each((i, el) => {
      const volcanoName = $(el).find("h3, .field-title").text().trim();
      const alertLevel = $(el).find(".alert-level, .field-alert").text().trim();
      const color = $(el).find(".aviation-color, .field-color").text().trim();

      if (
        volcanoName &&
        (alertLevel.toLowerCase().includes("warning") ||
          alertLevel.toLowerCase().includes("watch") ||
          color.toLowerCase().includes("orange") ||
          color.toLowerCase().includes("red"))
      ) {
        alerts.push({
          source: "USGS 美国地质调查局",
          volcano: volcanoName,
          country: "美国",
          status: `${alertLevel} / ${color}`.trim(),
          details: $(el).find("p, .field-summary").text().trim(),
          url: "https://www.usgs.gov/programs/VHP",
        });
      }
    });
  } catch (e) {
    console.error("USGS HTML fallback error:", e.message);
  }

  return alerts;
}

/**
 * 从新西兰 GeoNet 获取火山警报
 */
async function fetchGeoNetVolcanoes() {
  const alerts = [];
  try {
    // GeoNet API
    const response = await axios.get(
      "https://api.geonet.org.nz/volcano/val",
      {
        timeout: 15000,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)",
          Accept: "application/json",
        },
      }
    );

    const data = response.data;
    if (data && data.features && Array.isArray(data.features)) {
      for (const feature of data.features) {
        const props = feature.properties || {};
        const level = props.level || 0;

        if (level >= 1) {
          // VAL 1 及以上表示有活动
          alerts.push({
            source: "GeoNet 新西兰地质与核科学研究所",
            volcano: props.volcanoTitle || props.volcanoID || "未知火山",
            country: "新西兰",
            status: `VAL ${level} (火山警报级别)`,
            alertLevel: level,
            details: props.activity || "监测中",
            url: "https://www.geonet.org.nz/volcano",
          });
        }
      }
    }
  } catch (error) {
    console.error("GeoNet fetch error:", error.message);
  }
  return alerts;
}

/**
 * 从俄罗斯 KVERT 获取堪察加火山警报
 */
async function fetchKVERTVolcanoes() {
  const alerts = [];
  try {
    const response = await axios.get(
      "http://www.kscnet.ru/ivs/kvert/current_eng.php",
      {
        timeout: 15000,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)",
        },
      }
    );

    const $ = cheerio.load(response.data);

    $("table tr, .volcano-row").each((i, el) => {
      const cells = $(el).find("td");
      if (cells.length >= 3) {
        const volcanoName = $(cells[0]).text().trim();
        const colorCode = $(cells[1]).text().trim().toUpperCase();
        const remarks = $(cells[2]).text().trim();

        // 航空颜色代码：RED, ORANGE, YELLOW, GREEN
        if (
          volcanoName &&
          (colorCode === "RED" ||
            colorCode === "ORANGE" ||
            colorCode.includes("RED") ||
            colorCode.includes("ORANGE"))
        ) {
          alerts.push({
            source: "KVERT 堪察加火山喷发响应小组",
            volcano: volcanoName,
            country: "俄罗斯",
            status: `航空颜色代码: ${colorCode}`,
            colorCode: colorCode,
            details: remarks || "火山活跃",
            url: "http://www.kscnet.ru/ivs/kvert/index_eng.php",
          });
        }
      }
    });
  } catch (error) {
    console.error("KVERT fetch error:", error.message);
  }
  return alerts;
}

/**
 * 从智利 SERNAGEOMIN 获取火山警报
 */
async function fetchChileVolcanoes() {
  const alerts = [];
  try {
    const response = await axios.get(
      "https://rnvv.sernageomin.cl/",
      {
        timeout: 15000,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)",
        },
      }
    );

    const $ = cheerio.load(response.data);

    // 解析火山状态表格
    $(".volcano-card, table tr, .estado-volcan").each((i, el) => {
      const name = $(el).find(".volcano-name, td:first-child, h3").text().trim();
      const level = $(el).find(".alert-level, .nivel-alerta, td:nth-child(2)").text().trim();
      const status = $(el).find(".status, .estado").text().trim();

      if (
        name &&
        (level.toLowerCase().includes("naranja") ||
          level.toLowerCase().includes("roja") ||
          level.toLowerCase().includes("orange") ||
          level.toLowerCase().includes("red") ||
          level.includes("amarilla") ||
          level.includes("yellow"))
      ) {
        alerts.push({
          source: "SERNAGEOMIN 智利国家地质矿产局",
          volcano: name,
          country: "智利",
          status: level || status || "警戒中",
          details: $(el).text().substring(0, 200),
          url: "https://www.sernageomin.cl/red-nacional-de-vigilancia-volcanica/",
        });
      }
    });
  } catch (error) {
    console.error("Chile SERNAGEOMIN fetch error:", error.message);
  }
  return alerts;
}

/**
 * 从东京 VAAC 获取火山灰航空告警
 */
async function fetchTokyoVAAC() {
  const alerts = [];
  try {
    const response = await axios.get(
      "https://ds.data.jma.go.jp/svd/vaac/data/vaac_list.html",
      {
        timeout: 15000,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)",
        },
      }
    );

    const $ = cheerio.load(response.data);

    $("table tr").each((i, el) => {
      if (i === 0) return; // 跳过表头
      const cells = $(el).find("td");
      if (cells.length >= 4) {
        const date = $(cells[0]).text().trim();
        const volcano = $(cells[1]).text().trim();
        const area = $(cells[2]).text().trim();
        const link = $(cells[3]).find("a").attr("href");

        if (volcano) {
          alerts.push({
            source: "Tokyo VAAC 东京火山灰咨询中心",
            volcano: volcano,
            country: area || "西太平洋地区",
            status: "火山灰航空告警",
            details: `发布时间: ${date}`,
            date: date,
            url: link
              ? `https://ds.data.jma.go.jp/svd/vaac/data/${link}`
              : "https://ds.data.jma.go.jp/svd/vaac/data/index.html",
          });
        }
      }
    });
  } catch (error) {
    console.error("Tokyo VAAC fetch error:", error.message);
  }
  return alerts;
}

/**
 * 汇总所有数据源的火山告警
 */
async function getAllVolcanoAlerts() {
  console.error("开始获取全球火山告警数据...");

  // 并行获取所有数据源
  const results = await Promise.allSettled([
    fetchSmithsonianVolcanoes(),
    fetchJMAVolcanoes(),
    fetchIndonesiaVolcanoes(),
    fetchPhilippinesVolcanoes(),
    fetchUSGSVolcanoes(),
    fetchGeoNetVolcanoes(),
    fetchKVERTVolcanoes(),
    fetchChileVolcanoes(),
    fetchTokyoVAAC(),
  ]);

  const allAlerts = [];
  const sources = [
    "Smithsonian",
    "JMA",
    "Indonesia",
    "Philippines",
    "USGS",
    "GeoNet",
    "KVERT",
    "Chile",
    "Tokyo VAAC",
  ];

  results.forEach((result, index) => {
    if (result.status === "fulfilled" && result.value.length > 0) {
      console.error(`✓ ${sources[index]}: 获取到 ${result.value.length} 条告警`);
      allAlerts.push(...result.value);
    } else if (result.status === "rejected") {
      console.error(`✗ ${sources[index]}: 获取失败 - ${result.reason?.message || "未知错误"}`);
    } else {
      console.error(`○ ${sources[index]}: 无告警数据`);
    }
  });

  // 去重（基于火山名称和来源）
  const uniqueAlerts = [];
  const seen = new Set();

  for (const alert of allAlerts) {
    const key = `${alert.volcano}-${alert.source}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueAlerts.push(alert);
    }
  }

  return uniqueAlerts;
}

/**
 * 格式化告警信息为可读文本
 */
function formatAlerts(alerts) {
  if (alerts.length === 0) {
    return "🌋 **今日火山告警汇总**\n\n目前没有检测到重大火山喷发告警。\n\n所有监测系统运行正常。如需了解特定火山的详细信息，请访问相关监测机构网站。";
  }

  const today = new Date().toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  let output = `🌋 **火山喷发告警汇总**\n📅 ${today}\n\n`;
  output += `共检测到 **${alerts.length}** 条活跃火山告警：\n\n`;

  // 按危险程度排序
  const sortedAlerts = alerts.sort((a, b) => {
    const levelA = a.alertLevel || 0;
    const levelB = b.alertLevel || 0;
    return levelB - levelA;
  });

  // 分组显示
  const byCountry = {};
  for (const alert of sortedAlerts) {
    const country = alert.country || "未知地区";
    if (!byCountry[country]) {
      byCountry[country] = [];
    }
    byCountry[country].push(alert);
  }

  for (const [country, countryAlerts] of Object.entries(byCountry)) {
    output += `\n### 🗺️ ${country}\n`;

    for (const alert of countryAlerts) {
      output += `\n**🔥 ${alert.volcano}**\n`;
      output += `- 状态: ${alert.status}\n`;
      if (alert.details && alert.details.length > 10) {
        output += `- 详情: ${alert.details.substring(0, 150)}${alert.details.length > 150 ? "..." : ""}\n`;
      }
      output += `- 来源: ${alert.source}\n`;
      if (alert.url) {
        output += `- 链接: ${alert.url}\n`;
      }
    }
  }

  output += `\n---\n⚠️ **重要提示**: 以上信息来自多个官方监测机构，仅供参考。如需出行或做重要决策，请以当地官方发布的信息为准。`;

  return output;
}

// ========== MCP 工具定义 ==========

// 列出可用工具
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "get_volcano_alerts",
        description:
          "获取今日全球火山喷发告警信息。从环太平洋多个权威火山监测机构（包括Smithsonian全球火山计划、日本气象厅、印尼PVMBG、菲律宾PHIVOLCS、美国USGS、新西兰GeoNet、俄罗斯KVERT、智利SERNAGEOMIN、东京VAAC等）实时获取最新的火山活动警报。",
        inputSchema: {
          type: "object",
          properties: {
            region: {
              type: "string",
              description:
                "可选：筛选特定地区的火山告警，例如 'japan'、'indonesia'、'usa'、'pacific' 等。留空则返回全部告警。",
            },
          },
          required: [],
        },
      },
      {
        name: "get_volcano_info",
        description:
          "获取特定火山的详细信息和当前状态。",
        inputSchema: {
          type: "object",
          properties: {
            volcano_name: {
              type: "string",
              description: "火山名称，例如 'Fuji'、'Taal'、'Kilauea' 等",
            },
          },
          required: ["volcano_name"],
        },
      },
      {
        name: "list_monitoring_sources",
        description:
          "列出本服务支持的所有火山监测数据源及其官方网站链接。",
        inputSchema: {
          type: "object",
          properties: {},
          required: [],
        },
      },
    ],
  };
});

// 处理工具调用
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === "get_volcano_alerts") {
    try {
      let alerts = await getAllVolcanoAlerts();

      // 如果指定了地区筛选
      if (args?.region) {
        const region = args.region.toLowerCase();
        const regionMap = {
          japan: ["日本"],
          indonesia: ["印度尼西亚", "印尼"],
          usa: ["美国"],
          philippines: ["菲律宾"],
          newzealand: ["新西兰"],
          nz: ["新西兰"],
          russia: ["俄罗斯"],
          chile: ["智利"],
          pacific: [
            "日本",
            "印度尼西亚",
            "菲律宾",
            "新西兰",
            "俄罗斯",
            "智利",
            "美国",
          ],
        };

        const targetCountries = regionMap[region] || [region];
        alerts = alerts.filter((alert) =>
          targetCountries.some(
            (c) =>
              alert.country?.toLowerCase().includes(c.toLowerCase()) ||
              c.toLowerCase().includes(alert.country?.toLowerCase() || "")
          )
        );
      }

      const formattedOutput = formatAlerts(alerts);

      return {
        content: [
          {
            type: "text",
            text: formattedOutput,
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `获取火山告警数据时出错: ${error.message}\n\n请稍后重试，或直接访问以下官方网站查看最新信息：\n- https://volcano.si.edu/\n- https://www.jma.go.jp/bosai/map.html#contents=volcano`,
          },
        ],
        isError: true,
      };
    }
  }

  if (name === "get_volcano_info") {
    const volcanoName = args?.volcano_name;
    if (!volcanoName) {
      return {
        content: [
          {
            type: "text",
            text: "请提供火山名称。",
          },
        ],
        isError: true,
      };
    }

    // 先获取所有告警，看看是否有该火山的信息
    const alerts = await getAllVolcanoAlerts();
    const matchedAlerts = alerts.filter((a) =>
      a.volcano?.toLowerCase().includes(volcanoName.toLowerCase())
    );

    let output = `🌋 **${volcanoName} 火山信息**\n\n`;

    if (matchedAlerts.length > 0) {
      output += `⚠️ **当前状态: 活跃告警中**\n\n`;
      for (const alert of matchedAlerts) {
        output += `- 来源: ${alert.source}\n`;
        output += `- 状态: ${alert.status}\n`;
        output += `- 详情: ${alert.details}\n`;
        output += `- 链接: ${alert.url}\n\n`;
      }
    } else {
      output += `✅ 目前没有来自监测系统的活跃告警。\n\n`;
      output += `如需了解更多信息，请访问：\n`;
      output += `- Smithsonian GVP: https://volcano.si.edu/volcano.cfm?vn=${volcanoName}\n`;
      output += `- 或使用搜索功能: https://volcano.si.edu/search_volcano.cfm\n`;
    }

    return {
      content: [
        {
          type: "text",
          text: output,
        },
      ],
    };
  }

  if (name === "list_monitoring_sources") {
    const sources = `🌍 **火山监测数据源列表**

## 全球/综合性平台
- **Smithsonian 全球火山计划**: https://volcano.si.edu/
- **Wovodat 世界火山观测站数据库**: https://www.wovodat.org/

## 亚洲地区
- **日本气象厅 (JMA)**: https://www.jma.go.jp/bosai/map.html#contents=volcano
- **印尼 Magma Indonesia (PVMBG)**: https://magma.vsi.esdm.go.id/
- **菲律宾 PHIVOLCS**: https://www.phivolcs.dost.gov.ph/
- **俄罗斯 KVERT**: http://www.kscnet.ru/ivs/kvert/index_eng.php

## 北美地区
- **美国 USGS 火山危害计划**: https://www.usgs.gov/programs/VHP
- **阿拉斯加火山观测站 (AVO)**: https://avo.alaska.edu/
- **夏威夷火山观测站 (HVO)**: https://www.usgs.gov/observatories/hvo
- **墨西哥 CENAPRED**: https://www.gob.mx/cenapred

## 大洋洲地区
- **新西兰 GeoNet**: https://www.geonet.org.nz/volcano
- **瓦努阿图 VMGD**: https://www.vmgd.gov.vu/vmgd/index.php/geohazards/volcano

## 南美地区
- **智利 SERNAGEOMIN**: https://www.sernageomin.cl/red-nacional-de-vigilancia-volcanica/
- **厄瓜多尔 IGEPN**: https://www.igepn.edu.ec/
- **秘鲁 IGP**: https://www.igp.gob.pe/servicios/centro-vulcanologico-nacional/
- **哥伦比亚 SGC**: https://www.sgc.gov.co/

## 航空安全 (VAAC)
- **东京 VAAC**: https://ds.data.jma.go.jp/svd/vaac/data/index.html
- **安克雷奇 VAAC**: https://www.weather.gov/vaac/
- **达尔文 VAAC**: http://www.bom.gov.au/info/vaac/
- **华盛顿 VAAC**: https://www.ssd.noaa.gov/VAAC/
`;

    return {
      content: [
        {
          type: "text",
          text: sources,
        },
      ],
    };
  }

  return {
    content: [
      {
        type: "text",
        text: `未知的工具: ${name}`,
      },
    ],
    isError: true,
  };
});

// 启动服务器
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("🌋 Volcano Monitor MCP Server 已启动");
}

main().catch(console.error);
