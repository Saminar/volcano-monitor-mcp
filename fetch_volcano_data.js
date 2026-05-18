#!/usr/bin/env node

/**
 * 火山数据获取脚本 - 独立运行版本
 * 复用 volcano-monitor MCP 的数据源逻辑
 */

import axios from "axios";
import * as cheerio from "cheerio";
import { parseStringPromise } from "xml2js";

// ========== 数据源抓取 ==========

async function fetchJMAVolcanoes() {
  const alerts = [];
  try {
    const response = await axios.get(
      "https://www.jma.go.jp/bosai/volcano/data/vinfo.json",
      { timeout: 15000, headers: { "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)" } }
    );
    const data = response.data;
    if (data && Array.isArray(data)) {
      for (const volcano of data) {
        if (volcano.alertLevel && volcano.alertLevel >= 2) {
          alerts.push({
            source: "JMA 日本气象厅",
            volcano: volcano.volcanoName || volcano.name || "未知火山",
            country: "日本",
            country_code: "JP",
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
              country_code: "JP",
              status: `警戒级别 ${level}`,
              alertLevel: parseInt(level),
              details: remarks,
              url: "https://www.jma.go.jp/bosai/map.html#contents=volcano",
            });
          }
        }
      });
    } catch (e) { console.error("JMA fallback error:", e.message); }
  }
  return alerts;
}

async function fetchIndonesiaVolcanoes() {
  const alerts = [];
  try {
    const response = await axios.get("https://magma.vsi.esdm.go.id/api/vona", {
      timeout: 15000,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)", Accept: "application/json" },
    });
    const data = response.data;
    if (data && data.data && Array.isArray(data.data)) {
      for (const vona of data.data.slice(0, 20)) {
        alerts.push({
          source: "Magma Indonesia (PVMBG)",
          volcano: vona.volcano || vona.ga_nama_gapi || "未知火山",
          country: "印度尼西亚",
          country_code: "ID",
          status: vona.aviation_color || vona.color_code || "UNKNOWN",
          details: vona.remarks || vona.volcanic_activity || vona.hazards || "无详情",
          issuedDate: vona.issued ? vona.issued.split(" ")[0] : vona.date || "",
          url: "https://magma.vsi.esdm.go.id/",
        });
      }
    }
  } catch (error) { console.error("Indonesia fetch error:", error.message); }
  return alerts;
}

async function fetchGeoNetVolcanoes() {
  const alerts = [];
  try {
    const response = await axios.get("https://api.geonet.org.nz/volcano/val", {
      timeout: 15000,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)", Accept: "application/json" },
    });
    const data = response.data;
    if (data && data.features && Array.isArray(data.features)) {
      for (const feature of data.features) {
        const props = feature.properties || {};
        const level = props.level || 0;
        if (level >= 1) {
          alerts.push({
            source: "GeoNet 新西兰地质与核科学研究所",
            volcano: props.volcanoTitle || props.volcanoID || "未知火山",
            country: "新西兰",
            country_code: "NZ",
            status: `VAL ${level} (火山警报级别)`,
            alertLevel: level,
            details: props.activity || "监测中",
            url: "https://www.geonet.org.nz/volcano",
            latitude: feature.geometry?.coordinates?.[1],
            longitude: feature.geometry?.coordinates?.[0],
          });
        }
      }
    }
  } catch (error) { console.error("GeoNet fetch error:", error.message); }
  return alerts;
}

async function fetchTokyoVAAC() {
  const alerts = [];
  try {
    const response = await axios.get("https://ds.data.jma.go.jp/svd/vaac/data/vaac_list.html", {
      timeout: 15000,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)" },
    });
    const $ = cheerio.load(response.data);
    $("table tr").each((i, el) => {
      if (i === 0) return;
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
            country_code: "",
            status: "火山灰航空告警",
            details: `发布时间: ${date}`,
            date: date,
            url: link ? `https://ds.data.jma.go.jp/svd/vaac/data/${link}` : "https://ds.data.jma.go.jp/svd/vaac/data/index.html",
          });
        }
      }
    });
  } catch (error) { console.error("Tokyo VAAC fetch error:", error.message); }
  return alerts;
}

async function fetchSmithsonianVolcanoes() {
  const alerts = [];
  try {
    const response = await axios.get("https://volcano.si.edu/reports_weekly.cfm", {
      timeout: 15000,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0; +https://github.com/volcano-monitor)" },
    });
    const $ = cheerio.load(response.data);
    $(".report-volcano, .volcano-report, table tr").each((i, el) => {
      const text = $(el).text().trim();
      const volcanoName = $(el).find("a").first().text().trim() || $(el).find("td").first().text().trim();
      const country = $(el).find(".country, td:nth-child(2)").text().trim() || "";
      if (volcanoName && volcanoName.length > 2 && volcanoName.length < 100) {
        const activityKeywords = ["eruption", "explosion", "ash", "lava", "seismic", "elevated", "activity", "alert"];
        const hasActivity = activityKeywords.some(kw => text.toLowerCase().includes(kw));
        if (hasActivity) {
          alerts.push({
            source: "Smithsonian GVP (全球火山计划)",
            volcano: volcanoName,
            country: country,
            country_code: "",
            status: "活跃",
            details: text.substring(0, 300),
            url: "https://volcano.si.edu/reports_weekly.cfm",
          });
        }
      }
    });
  } catch (error) { console.error("Smithsonian fetch error:", error.message); }
  return alerts;
}

// ========== 主流程 ==========

function countryCodeToFlag(code) {
  if (!code || code.length !== 2) return "🌍";
  return String.fromCodePoint(...code.toUpperCase().split("").map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
}

function toAlertLevel(alert) {
  if (alert.alertLevel >= 4 || (alert.status && (alert.status.includes("RED") || alert.status.includes("red")))) return "RED";
  if (alert.alertLevel >= 3 || (alert.status && (alert.status.includes("ORANGE") || alert.status.includes("orange") || alert.status.includes("警戒级别 3")))) return "ORANGE";
  if (alert.alertLevel >= 2 || (alert.status && (alert.status.includes("YELLOW") || alert.status.includes("yellow")))) return "YELLOW";
  return "GREEN";
}

async function main() {
  console.error("开始获取全球火山告警数据...");

  const results = await Promise.allSettled([
    fetchSmithsonianVolcanoes(),
    fetchJMAVolcanoes(),
    fetchIndonesiaVolcanoes(),
    fetchGeoNetVolcanoes(),
    fetchTokyoVAAC(),
  ]);

  const allAlerts = [];
  const sources = ["Smithsonian", "JMA", "Indonesia", "GeoNet", "Tokyo VAAC"];

  results.forEach((result, index) => {
    if (result.status === "fulfilled" && result.value.length > 0) {
      console.error(`✓ ${sources[index]}: ${result.value.length} 条告警`);
      allAlerts.push(...result.value);
    } else if (result.status === "rejected") {
      console.error(`✗ ${sources[index]}: 失败 - ${result.reason?.message || "未知错误"}`);
    } else {
      console.error(`○ ${sources[index]}: 无告警`);
    }
  });

  // 去重
  const uniqueAlerts = [];
  const seen = new Set();
  for (const alert of allAlerts) {
    const key = `${alert.volcano}-${alert.source}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueAlerts.push(alert);
    }
  }

  // 转换为 API 格式
  const apiAlerts = uniqueAlerts.map(a => ({
    name: a.volcano,
    name_zh: a.volcano,
    country: a.country,
    country_flag: a.country_code ? countryCodeToFlag(a.country_code) : "🌍",
    alert_level: toAlertLevel(a),
    status_text: a.status,
    description: (a.details || "").substring(0, 300),
    source: a.source,
    time_ago: "刚刚",
    latitude: a.latitude || 0,
    longitude: a.longitude || 0,
  }));

  // 统计
  const stats = {
    danger_count: apiAlerts.filter(a => a.alert_level === "RED").length,
    warning_count: apiAlerts.filter(a => a.alert_level === "ORANGE").length,
    monitoring_count: apiAlerts.filter(a => a.alert_level === "YELLOW" || a.alert_level === "GREEN").length,
  };

  // 输出 JSON
  const output = {
    alerts: apiAlerts,
    stats: stats,
    total: apiAlerts.length,
    timestamp: new Date().toISOString(),
  };

  console.log(JSON.stringify(output));
}

main().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
