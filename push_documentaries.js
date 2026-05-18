#!/usr/bin/env node

/**
 * 火山纪录片搜索与推送脚本
 * 使用 DuckDuckGo HTML 搜索获取纪录片信息
 */

const API_URL = "https://fifthseason-2gmfmtu924c5c564.service.tcloudbase.com/updateVolcanoData";

// 今天推送的火山列表
const VOLCANOES = [
  { name: "White Island", zh: "怀特岛火山" },
  { name: "MAYON", zh: "马荣火山" },
  { name: "KANLAON", zh: "坎拉翁火山" },
  { name: "SAKURAJIMA", zh: "樱岛火山" },
  { name: "TAAL", zh: "塔尔火山" },
  { name: "KLYUCHEVSKOY", zh: "克柳切夫火山" },
  { name: "SHEVELUCH", zh: "舍韦卢奇火山" },
  { name: "SUWANOSEJIMA", zh: "�的之岛火山" },
  { name: "Ruapehu", zh: "鲁阿佩胡火山" },
];

const SOURCE_EMOJI = {
  "bbc": "🎬", "BBC": "🎬",
  "national geographic": "🌍", "natgeo": "🌍", "National Geographic": "🌍",
  "pbs": "📺", "PBS": "📺",
  "nhk": "🇯🇵", "NHK": "🇯🇵",
  "arte": "🇪🇺", "ARTE": "🇪🇺",
  "curiositystream": "🔬", "CuriosityStream": "🔬",
  "bilibili": "📱", "Bilibili": "📱",
  "cctv": "📡", "CCTV": "📡",
  "youtube": "▶️", "YouTube": "▶️",
  "smithsonian": "🏛️", "Smithsonian": "🏛️",
  "discovery": "🔭", "Discovery": "🔭",
};

function getSourceEmoji(source) {
  for (const [key, emoji] of Object.entries(SOURCE_EMOJI)) {
    if (source.toLowerCase().includes(key.toLowerCase())) return emoji;
  }
  return "🎥";
}

function detectSource(url, title) {
  if (url.includes("bbc.")) return "BBC";
  if (url.includes("nationalgeographic.")) return "National Geographic";
  if (url.includes("pbs.org")) return "PBS";
  if (url.includes("nhk.")) return "NHK";
  if (url.includes("arte.tv")) return "ARTE";
  if (url.includes("curiositystream.")) return "CuriosityStream";
  if (url.includes("bilibili.")) return "Bilibili";
  if (url.includes("youtube.") || url.includes("youtu.be")) return "YouTube";
  if (url.includes("smithsonian")) return "Smithsonian";
  if (url.includes("discovery.")) return "Discovery";
  if (url.includes("imdb.")) return "IMDb";
  if (url.includes("wikipedia.")) return "Wikipedia";
  return "Web";
}

async function fetchHtml(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function parseDDGResults(html) {
  const results = [];
  const linkRegex = /<a[^>]+class="result__a"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
  const links = [...html.matchAll(linkRegex)];
  const snippets = [...html.matchAll(snippetRegex)];
  
  for (let i = 0; i < links.length && i < 10; i++) {
    const url = decodeURIComponent(links[i][1].replace(/.*uddg=/, "").replace(/&.*/, ""));
    const title = links[i][2].replace(/<[^>]+>/g, "").trim();
    const snippet = snippets[i] ? snippets[i][1].replace(/<[^>]+>/g, "").trim() : "";
    
    if (url && title && !url.includes("duckduckgo.com") && !url.includes("ad_provider")) {
      results.push({ title, url, snippet });
    }
  }
  return results;
}

async function searchDocumentaries(volcanoName) {
  const query = `${volcanoName} volcano documentary film`;
  const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  
  try {
    const html = await fetchHtml(ddgUrl);
    const results = parseDDGResults(html);
    
    return results.slice(0, 7).map(r => {
      const source = detectSource(r.url, r.title);
      return {
        title: r.title.substring(0, 100),
        type: "video",
        source,
        cover_emoji: getSourceEmoji(source),
        description: (r.snippet || r.title).substring(0, 200),
        url: r.url,
        duration: "Unknown",
      };
    });
  } catch(e) {
    console.error(`  搜索 ${volcanoName} 失败: ${e.message}`);
    return [];
  }
}

async function main() {
  console.error("🎬 开始搜索火山纪录片...\n");

  // Step 1: 清空资源
  console.error("🗑️ 清空云端纪录片资源...");
  try {
    const resp = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clear_resources" }),
    });
    const data = await resp.json();
    console.error(`  ✓ ${data.message || "成功"}`);
  } catch(e) {
    console.error(`  ✗ ${e.message}`);
  }

  // Step 2: 搜索每个火山的纪录片
  const allResults = {};
  let successCount = 0;
  
  for (const v of VOLCANOES) {
    console.error(`\n🔍 搜索: ${v.zh} (${v.name})...`);
    
    // 为了避免被限速，每次搜索间隔 2 秒
    if (successCount > 0) {
      await new Promise(r => setTimeout(r, 2000));
    }
    
    const docs = await searchDocumentaries(v.name);
    
    if (docs.length > 0) {
      allResults[v.name] = docs;
      console.error(`  ✓ 找到 ${docs.length} 部纪录片`);
      successCount++;
      
      // 推送
      try {
        const resp = await fetch(API_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_resources",
            volcano_name: v.name,
            resources: docs,
          }),
        });
        const data = await resp.json();
        console.error(`  📤 推送: ${data.message || "成功"}`);
      } catch(e) {
        console.error(`  ✗ 推送失败: ${e.message}`);
      }
    } else {
      console.error(`  ○ 无结果`);
    }
  }

  // 汇总
  console.error(`\n📊 纪录片搜索完成: ${successCount}/${VOLCANOES.length} 个火山有结果`);
  
  // 输出 JSON
  const output = {
    resources: allResults,
    volcanoes_searched: VOLCANOES.length,
    volcanoes_with_results: successCount,
    timestamp: new Date().toISOString(),
  };
  console.log(JSON.stringify(output));
}

main().catch(err => { console.error("Fatal:", err); process.exit(1); });
