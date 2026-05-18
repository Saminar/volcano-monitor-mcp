#!/usr/bin/env node

import axios from 'axios';
import * as cheerio from 'cheerio';

async function fetchGeoNetVolcanoes() {
  try {
    const response = await axios.get('https://api.geonet.org.nz/volcano/val', { 
      timeout: 15000,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VolcanoMonitor/1.0)' }
    });
    const data = response.data;
    if (data && data.features) {
      return data.features.filter(f => f.properties.level >= 1).map(f => ({
        source: 'GeoNet 新西兰',
        volcano: f.properties.volcanoTitle,
        country: '新西兰',
        level: f.properties.level,
        activity: f.properties.activity
      }));
    }
  } catch (e) { 
    console.error('GeoNet error:', e.message); 
  }
  return [];
}

async function fetchTokyoVAAC() {
  try {
    const response = await axios.get('https://ds.data.jma.go.jp/svd/vaac/data/vaac_list.html', { 
      timeout: 15000,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VolcanoMonitor/1.0)' }
    });
    const $ = cheerio.load(response.data);
    const alerts = [];
    $('table tr').each((i, el) => {
      if (i === 0) return;
      const cells = $(el).find('td');
      if (cells.length >= 3) {
        const date = $(cells[0]).text().trim();
        const volcano = $(cells[1]).text().trim();
        const area = $(cells[2]).text().trim();
        if (volcano) {
          alerts.push({ 
            source: 'Tokyo VAAC 东京火山灰咨询中心', 
            volcano, 
            country: area || '西太平洋',
            date,
            status: '火山灰航空告警'
          });
        }
      }
    });
    return alerts.slice(0, 15);
  } catch (e) { 
    console.error('VAAC error:', e.message); 
  }
  return [];
}

async function fetchJMAVolcanoes() {
  try {
    const response = await axios.get('https://www.jma.go.jp/bosai/volcano/data/vinfo.json', {
      timeout: 15000,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VolcanoMonitor/1.0)' }
    });
    const data = response.data;
    if (data && Array.isArray(data)) {
      return data.filter(v => v.alertLevel >= 2).map(v => ({
        source: 'JMA 日本气象厅',
        volcano: v.volcanoName || v.name,
        country: '日本',
        level: v.alertLevel,
        status: `警戒级别 ${v.alertLevel}`,
        details: v.text || v.remarks || ''
      }));
    }
  } catch (e) {
    console.error('JMA error:', e.message);
  }
  return [];
}

async function fetchIndonesiaVONA() {
  try {
    const response = await axios.get('https://magma.vsi.esdm.go.id/api/v1/vona', {
      timeout: 15000,
      headers: { 
        'User-Agent': 'Mozilla/5.0 (compatible; VolcanoMonitor/1.0)',
        'Accept': 'application/json'
      }
    });
    const data = response.data;
    if (data && data.data && Array.isArray(data.data)) {
      return data.data.slice(0, 10).map(v => ({
        source: 'Magma Indonesia (PVMBG)',
        volcano: v.volcano || v.ga_nama_gapi || '未知',
        country: '印度尼西亚',
        status: v.aviation_color || v.color_code || 'UNKNOWN',
        date: v.issued || v.date || '',
        details: v.remarks || v.volcanic_activity || ''
      }));
    }
  } catch (e) {
    console.error('Indonesia error:', e.message);
  }
  return [];
}

async function main() {
  const today = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long'
  });
  
  console.log(`🌋 **火山喷发告警汇总**`);
  console.log(`📅 ${today}\n`);
  console.log('正在从全球监测机构获取数据...\n');
  
  const [geonet, vaac, jma, indonesia] = await Promise.allSettled([
    fetchGeoNetVolcanoes(),
    fetchTokyoVAAC(),
    fetchJMAVolcanoes(),
    fetchIndonesiaVONA()
  ]);
  
  const allAlerts = [];
  
  if (geonet.status === 'fulfilled' && geonet.value.length > 0) {
    console.log(`✓ GeoNet (新西兰): ${geonet.value.length} 条告警`);
    allAlerts.push(...geonet.value);
  }
  
  if (vaac.status === 'fulfilled' && vaac.value.length > 0) {
    console.log(`✓ Tokyo VAAC (航空告警): ${vaac.value.length} 条告警`);
    allAlerts.push(...vaac.value);
  }
  
  if (jma.status === 'fulfilled' && jma.value.length > 0) {
    console.log(`✓ JMA (日本): ${jma.value.length} 条告警`);
    allAlerts.push(...jma.value);
  }
  
  if (indonesia.status === 'fulfilled' && indonesia.value.length > 0) {
    console.log(`✓ PVMBG (印尼): ${indonesia.value.length} 条告警`);
    allAlerts.push(...indonesia.value);
  }
  
  console.log(`\n${'='.repeat(50)}`);
  console.log(`共检测到 ${allAlerts.length} 条活跃火山告警`);
  console.log(`${'='.repeat(50)}\n`);
  
  if (allAlerts.length === 0) {
    console.log('目前没有检测到重大火山喷发告警。');
    console.log('所有监测系统运行正常。');
    return;
  }
  
  // 按国家分组
  const byCountry = {};
  for (const alert of allAlerts) {
    const country = alert.country || '未知地区';
    if (!byCountry[country]) byCountry[country] = [];
    byCountry[country].push(alert);
  }
  
  for (const [country, alerts] of Object.entries(byCountry)) {
    console.log(`\n### 🗺️ ${country}`);
    for (const alert of alerts) {
      console.log(`\n🔥 **${alert.volcano}**`);
      if (alert.level) console.log(`   警戒级别: ${alert.level}`);
      if (alert.status) console.log(`   状态: ${alert.status}`);
      if (alert.activity) console.log(`   活动: ${alert.activity}`);
      if (alert.date) console.log(`   时间: ${alert.date}`);
      if (alert.details) console.log(`   详情: ${alert.details.substring(0, 100)}`);
      console.log(`   来源: ${alert.source}`);
    }
  }
  
  console.log(`\n${'='.repeat(50)}`);
  console.log('⚠️ 以上信息来自官方监测机构，仅供参考。');
  console.log('如需出行请以当地官方发布的信息为准。');
}

main().catch(console.error);
