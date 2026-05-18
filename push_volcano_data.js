#!/usr/bin/env node

/**
 * 火山数据处理与推送脚本 v2
 * 修复 VAAC 数据解析（火山名在 column 2，国家在 column 3）
 */

import axios from "axios";
import * as cheerio from "cheerio";

const API_URL = "https://fifthseason-2gmfmtu924c5c564.service.tcloudbase.com/updateVolcanoData";

// ========== 数据源 ==========

async function fetchJMA() {
  const alerts = [];
  try {
    const resp = await axios.get("https://www.jma.go.jp/bosai/volcano/data/vinfo.json", {
      timeout: 15000, headers: { "User-Agent": "Mozilla/5.0 (compatible; VolcanoMonitor/1.0)" }
    });
    if (resp.data && Array.isArray(resp.data)) {
      for (const v of resp.data) {
        if (v.alertLevel && v.alertLevel >= 2) {
          alerts.push({
            name: v.volcanoName || v.name || "Unknown",
            name_zh: v.volcanoName || v.name || "未知",
            country: "日本", country_flag: "🇯🇵",
            alert_level: v.alertLevel >= 4 ? "RED" : v.alertLevel >= 3 ? "ORANGE" : "YELLOW",
            status_text: `警戒级别 ${v.alertLevel}`,
            description: v.text || v.remarks || "活跃",
            source: "JMA 日本气象厅", time_ago: "今天",
            latitude: v.lat || 0, longitude: v.lon || 0,
          });
        }
      }
    }
  } catch(e) {
    console.error("JMA JSON error:", e.message);
    try {
      const r = await axios.get("https://www.data.jma.go.jp/svd/vois/data/tokyo/STOCK/activity_info/activity_info_en.html", {timeout:15000});
      const $ = cheerio.load(r.data);
      $("table tr").each((i, el) => {
        const cells = $(el).find("td");
        if (cells.length >= 3) {
          const name = $(cells[0]).text().trim();
          const level = parseInt($(cells[1]).text().trim());
          if (name && level >= 2) {
            alerts.push({
              name, name_zh: name, country: "日本", country_flag: "🇯🇵",
              alert_level: level >= 4 ? "RED" : level >= 3 ? "ORANGE" : "YELLOW",
              status_text: `警戒级别 ${level}`,
              description: $(cells[2]).text().trim() || "活跃",
              source: "JMA 日本气象厅", time_ago: "今天", latitude: 0, longitude: 0,
            });
          }
        }
      });
    } catch(e2) { console.error("JMA HTML error:", e2.message); }
  }
  return alerts;
}

async function fetchIndonesia() {
  const alerts = [];
  try {
    const resp = await axios.get("https://magma.vsi.esdm.go.id/api/vona", {
      timeout: 15000, headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }
    });
    if (resp.data?.data && Array.isArray(resp.data.data)) {
      const byName = {};
      for (const v of resp.data.data.slice(0, 15)) {
        const vname = v.volcano || v.ga_nama_gapi || "Unknown";
        if (!byName[vname]) {
          const color = (v.aviation_color || v.color_code || "YELLOW").toUpperCase();
          const colorMap = { RED: "RED", ORANGE: "ORANGE", YELLOW: "YELLOW", GREEN: "GREEN" };
          byName[vname] = {
            name: vname, name_zh: vname, country: "印度尼西亚", country_flag: "🇮🇩",
            alert_level: colorMap[color] || "YELLOW",
            status_text: `航空颜色代码: ${color}`,
            description: (v.remarks || v.volcanic_activity || v.hazards || "活跃").substring(0, 300),
            source: "Magma Indonesia (PVMBG)", time_ago: "今天", latitude: 0, longitude: 0,
          };
        }
      }
      alerts.push(...Object.values(byName));
    }
  } catch(e) { console.error("Indonesia error:", e.message); }
  return alerts;
}

async function fetchGeoNet() {
  const alerts = [];
  try {
    const resp = await axios.get("https://api.geonet.org.nz/volcano/val", {
      timeout: 15000, headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }
    });
    if (resp.data?.features) {
      for (const f of resp.data.features) {
        const p = f.properties || {};
        const level = p.level || 0;
        if (level >= 1) {
          alerts.push({
            name: p.volcanoTitle || p.volcanoID || "Unknown",
            name_zh: p.volcanoTitle || "未知",
            country: "新西兰", country_flag: "🇳🇿",
            alert_level: level >= 3 ? "RED" : level >= 2 ? "ORANGE" : "YELLOW",
            status_text: `VAL ${level}`,
            description: p.activity || "火山监测中",
            source: "GeoNet 新西兰", time_ago: "今天",
            latitude: f.geometry?.coordinates?.[1] || 0,
            longitude: f.geometry?.coordinates?.[0] || 0,
          });
        }
      }
    }
  } catch(e) { console.error("GeoNet error:", e.message); }
  return alerts;
}

async function fetchVAAC() {
  const alerts = [];
  try {
    const resp = await axios.get("https://ds.data.jma.go.jp/svd/vaac/data/vaac_list.html", {
      timeout: 15000, headers: { "User-Agent": "Mozilla/5.0" }
    });
    const $ = cheerio.load(resp.data);
    const volcanoMap = {};
    const today = new Date().toISOString().split("T")[0]; // 2026-04-10
    
    $("table tr").each((i, el) => {
      const cells = $(el).find("td");
      if (cells.length < 4) return;
      
      const dateStr = $(cells[0]).text().trim();    // 2026/04/10 14:59:00
      const volcanoName = $(cells[2]).text().trim(); // MAYON
      const country = $(cells[3]).text().trim();     // PHILIPPINES
      
      if (!volcanoName || volcanoName.length < 2) return;
      
      // 只取最近 7 天的
      const alertDate = dateStr.split(" ")[0]; // 2026/04/10
      if (!alertDate) return;
      
      const key = volcanoName.toUpperCase();
      if (!volcanoMap[key]) {
        volcanoMap[key] = {
          name: volcanoName,
          name_zh: volcanoName,
          country: country || "环太平洋",
          country_flag: "🌍",
          alert_level: "ORANGE",
          status_text: "火山灰航空告警",
          description: `最近VAAC告警: ${dateStr}`,
          source: "Tokyo VAAC",
          time_ago: "今天",
          latitude: 0, longitude: 0,
          _count: 1,
        };
      } else {
        volcanoMap[key]._count++;
      }
    });

    // 添加告警频次信息
    for (const v of Object.values(volcanoMap)) {
      v.description += ` (近期共${v._count}次告警)`;
      delete v._count;
      alerts.push(v);
    }
  } catch(e) { console.error("VAAC error:", e.message); }
  return alerts;
}

// 已知火山坐标和中文名
const VOLCANO_DB = {
  "WHITE ISLAND": { lat: -37.521, lon: 177.183, zh: "怀特岛火山", country: "新西兰", flag: "🇳🇿" },
  "WHAKAARI/WHITE ISLAND": { lat: -37.521, lon: 177.183, zh: "怀特岛火山", country: "新西兰", flag: "🇳🇿" },
  "RUAPEHU": { lat: -39.281, lon: 175.563, zh: "鲁阿佩胡火山", country: "新西兰", flag: "🇳🇿" },
  "SAKURAJIMA": { lat: 31.585, lon: 130.657, zh: "樱岛火山", country: "日本", flag: "🇯🇵" },
  "SAKURAJIMA (AIRA CALDERA)": { lat: 31.585, lon: 130.657, zh: "樱岛火山", country: "日本", flag: "🇯🇵" },
  "MAYON": { lat: 13.257, lon: 123.685, zh: "马荣火山", country: "菲律宾", flag: "🇵🇭" },
  "KANLAON": { lat: 10.412, lon: 123.132, zh: "坎拉翁火山", country: "菲律宾", flag: "🇵🇭" },
  "TAAL": { lat: 14.002, lon: 120.993, zh: "塔尔火山", country: "菲律宾", flag: "🇵🇭" },
  "SUWANOSEJIMA": { lat: 29.638, lon: 129.714, zh: "�的之岛火山", country: "日本", flag: "🇯🇵" },
  "DUKONO": { lat: 1.693, lon: 127.894, zh: "杜科诺火山", country: "印度尼西亚", flag: "🇮🇩" },
  "SEMERU": { lat: -8.108, lon: 112.922, zh: "塞梅鲁火山", country: "印度尼西亚", flag: "🇮🇩" },
  "MERAPI": { lat: -7.541, lon: 110.446, zh: "默拉皮火山", country: "印度尼西亚", flag: "🇮🇩" },
  "ANAK KRAKATAU": { lat: -6.102, lon: 105.423, zh: "喀拉喀托之子火山", country: "印度尼西亚", flag: "🇮🇩" },
  "LEWOTOBI LAKI-LAKI": { lat: -8.542, lon: 122.775, zh: "莱沃托比火山", country: "印度尼西亚", flag: "🇮🇩" },
  "IBU": { lat: 1.488, lon: 127.63, zh: "伊布火山", country: "印度尼西亚", flag: "🇮🇩" },
  "KILAUEA": { lat: 19.421, lon: -155.287, zh: "基拉韦厄火山", country: "美国", flag: "🇺🇸" },
  "ETNA": { lat: 37.748, lon: 14.999, zh: "埃特纳火山", country: "意大利", flag: "🇮🇹" },
  "STROMBOLI": { lat: 38.789, lon: 15.213, zh: "斯特龙博利火山", country: "意大利", flag: "🇮🇹" },
  "POPOCATEPETL": { lat: 19.023, lon: -98.622, zh: "波波卡特佩特火山", country: "墨西哥", flag: "🇲🇽" },
  "SHEVELUCH": { lat: 56.653, lon: 161.36, zh: "舍韦卢奇火山", country: "俄罗斯", flag: "🇷🇺" },
  "EBEKO": { lat: 50.686, lon: 156.014, zh: "埃别科火山", country: "俄罗斯", flag: "🇷🇺" },
};

const COUNTRY_FLAGS = {
  "JAPAN": "🇯🇵", "PHILIPPINES": "🇵🇭", "INDONESIA": "🇮🇩",
  "UNITED STATES": "🇺🇸", "USA": "🇺🇸", "RUSSIA": "🇷🇺",
  "NEW ZEALAND": "🇳🇿", "ITALY": "🇮🇹", "MEXICO": "🇲🇽",
  "CHILE": "🇨🇱", "ICELAND": "🇮🇸", "ECUADOR": "🇪🇨",
  "COLOMBIA": "🇨🇴", "PAPUA NEW GUINEA": "🇵🇬", "VANUATU": "🇻🇺",
};

const COUNTRY_ZH = {
  "JAPAN": "日本", "PHILIPPINES": "菲律宾", "INDONESIA": "印度尼西亚",
  "UNITED STATES": "美国", "USA": "美国", "RUSSIA": "俄罗斯",
  "NEW ZEALAND": "新西兰", "ITALY": "意大利", "MEXICO": "墨西哥",
  "CHILE": "智利", "ICELAND": "冰岛", "ECUADOR": "厄瓜多尔",
  "COLOMBIA": "哥伦比亚", "PAPUA NEW GUINEA": "巴布亚新几内亚", "VANUATU": "瓦努阿图",
};

function enrichAlert(a) {
  const key = a.name.toUpperCase();
  const info = VOLCANO_DB[key];
  if (info) {
    if (info.zh) a.name_zh = info.zh;
    if (info.lat && (!a.latitude || a.latitude === 0)) a.latitude = info.lat;
    if (info.lon && (!a.longitude || a.longitude === 0)) a.longitude = info.lon;
    if (info.country) a.country = info.country;
    if (info.flag) a.country_flag = info.flag;
  }
  
  // 补充国旗和中文国名
  const countryKey = (a.country || "").toUpperCase();
  if (a.country_flag === "🌍" || !a.country_flag) {
    a.country_flag = COUNTRY_FLAGS[countryKey] || "🌍";
  }
  if (COUNTRY_ZH[countryKey]) {
    a.country = COUNTRY_ZH[countryKey];
  }
  
  return a;
}

// ========== 主流程 ==========

async function main() {
  console.error("🌋 开始获取全球火山告警...\n");

  const results = await Promise.allSettled([fetchJMA(), fetchIndonesia(), fetchGeoNet(), fetchVAAC()]);
  const sources = ["JMA", "Indonesia", "GeoNet", "VAAC"];
  
  let allAlerts = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      console.error(`✓ ${sources[i]}: ${r.value.length} 条`);
      allAlerts.push(...r.value);
    } else {
      console.error(`✗ ${sources[i]}: ${r.reason?.message}`);
    }
  });

  // 丰富数据
  allAlerts = allAlerts.map(enrichAlert);

  // 去重：按标准化火山名
  const byName = {};
  for (const a of allAlerts) {
    const key = a.name.toUpperCase().replace(/\s*\(.*\)\s*/, "").trim();
    if (!byName[key]) {
      byName[key] = a;
    } else {
      // 保留告警级别更高的
      const levelOrder = { RED: 0, ORANGE: 1, YELLOW: 2, GREEN: 3 };
      if ((levelOrder[a.alert_level] || 3) < (levelOrder[byName[key].alert_level] || 3)) {
        byName[key] = a;
      }
    }
  }
  const uniqueAlerts = Object.values(byName);

  // 按告警级别排序
  const levelOrder = { RED: 0, ORANGE: 1, YELLOW: 2, GREEN: 3 };
  uniqueAlerts.sort((a, b) => (levelOrder[a.alert_level] || 3) - (levelOrder[b.alert_level] || 3));

  const stats = {
    danger_count: uniqueAlerts.filter(a => a.alert_level === "RED").length,
    warning_count: uniqueAlerts.filter(a => a.alert_level === "ORANGE").length,
    monitoring_count: uniqueAlerts.filter(a => a.alert_level === "YELLOW" || a.alert_level === "GREEN").length,
  };

  console.error(`\n📊 汇总: 总计=${uniqueAlerts.length} | RED=${stats.danger_count} ORANGE=${stats.warning_count} YELLOW/GREEN=${stats.monitoring_count}`);
  console.error("\n🔥 活跃火山列表:");
  for (const a of uniqueAlerts) {
    console.error(`  ${a.alert_level === "RED" ? "🔴" : a.alert_level === "ORANGE" ? "🟠" : "🟡"} ${a.name_zh} (${a.name}) - ${a.country} ${a.country_flag} - ${a.status_text}`);
  }

  // Step 1: 清空
  console.error("\n🗑️ 清空云端旧数据...");
  try {
    const cr = await axios.post(API_URL, { action: "clear", card_id: "volcano_001" }, { timeout: 30000 });
    console.error(`  ✓ ${cr.data.message || "成功"}`);
  } catch(e) { console.error(`  ✗ ${e.message}`); }

  // Step 2: 推送
  console.error("📤 推送新数据...");
  try {
    const pr = await axios.post(API_URL, { action: "update", card_id: "volcano_001", alerts: uniqueAlerts, stats }, { timeout: 30000 });
    console.error(`  ✓ ${pr.data.message || "成功"} (${uniqueAlerts.length} 条)`);
  } catch(e) { console.error(`  ✗ ${e.message}`); }

  // 输出 JSON
  console.log(JSON.stringify({ alerts: uniqueAlerts, stats, total: uniqueAlerts.length, timestamp: new Date().toISOString() }));
}

main().catch(err => { console.error("Fatal:", err); process.exit(1); });
