# 🌋 Volcano Monitor MCP

一个用于获取**全球火山喷发告警**信息的 MCP (Model Context Protocol) 服务，聚合 9+ 权威火山监测机构的实时数据。

## ✨ 功能特性

- **多数据源聚合**: 从全球 9+ 个权威火山监测机构获取实时数据
- **实时告警**: 获取当日最新的火山喷发告警信息
- **地区筛选**: 支持按地区过滤火山告警
- **详细信息**: 查询特定火山的状态和相关信息

## 📡 支持的数据源

### 全球/综合性平台
- Smithsonian 全球火山计划 (GVP)
- Wovodat 世界火山观测站数据库

### 环太平洋地区
| 国家/地区 | 机构 | 覆盖范围 |
|----------|------|---------|
| 日本 | JMA 气象厅 | 全日本活火山 |
| 印度尼西亚 | PVMBG / Magma Indonesia | 全印尼活火山 |
| 菲律宾 | PHIVOLCS | 塔尔、马荣等 |
| 美国 | USGS 火山危害计划 | 阿拉斯加、夏威夷、级联等 |
| 新西兰 | GeoNet | 全新西兰活火山 |
| 俄罗斯 | KVERT | 堪察加半岛、千岛群岛 |
| 智利 | SERNAGEOMIN | 全智利活火山 |

### 航空安全 (VAAC)
- 东京 VAAC - 覆盖东亚、西北太平洋

## 🛠️ 可用工具

### 1. `get_volcano_alerts`
获取今日全球火山喷发告警信息。
- `region` (可选): 筛选特定地区，如 `japan`、`indonesia`、`usa`、`pacific` 等

### 2. `get_volcano_info`
获取特定火山的详细信息和当前状态。
- `volcano_name` (必填): 如 `Fuji`、`Taal`、`Kilauea`

### 3. `list_monitoring_sources`
列出所有支持的火山监测数据源及其官方网站。

## 🚀 快速安装

### 1. 克隆仓库

```bash
git clone https://github.com/Saminar/volcano-monitor-mcp.git
cd volcano-monitor-mcp
npm install
```

### 2. 在 Claude CLI / Claude Code 中注册

#### 方式一：使用 `claude mcp add` 命令（推荐）

```bash
claude mcp add volcano-monitor -- node /absolute/path/to/volcano-monitor-mcp/index.js
```

#### 方式二：手动编辑配置文件

编辑 `~/.claude.json`（或 Claude Code 设置中的 MCP 配置），加入：

```json
{
  "mcpServers": {
    "volcano-monitor": {
      "command": "node",
      "args": ["/absolute/path/to/volcano-monitor-mcp/index.js"],
      "type": "stdio"
    }
  }
}
```

### 3. 在 WorkBuddy 中注册

编辑 `~/.workbuddy/mcp.json`：

```json
{
  "mcpServers": {
    "volcano-monitor": {
      "command": "node",
      "args": ["/absolute/path/to/volcano-monitor-mcp/index.js"],
      "type": "stdio",
      "disabled": false
    }
  }
}
```

### 4. 重启客户端

配置完成后重启 Claude CLI / Claude Code / WorkBuddy。

## 💬 使用示例

配置完成后，你可以直接向 AI 提问：

- "今天哪些火山要喷发？"
- "获取最新的火山喷发告警"
- "印尼有哪些火山在活动？"
- "富士山现在安全吗？"
- "塔尔火山有告警吗？"

## ⚠️ 告警级别说明

### 日本气象厅 (JMA) 警戒级别
| 级别 | 含义 |
|-----|------|
| 1 | 需注意活火山 |
| 2 | 禁止进入火口周边 |
| 3 | 禁止进入火山 |
| 4 | 准备避难 |
| 5 | 立即避难 |

### 航空颜色代码 (VAAC/ICAO)
| 颜色 | 含义 |
|-----|------|
| 🟢 GREEN | 火山正常状态 |
| 🟡 YELLOW | 火山活动高于正常水平 |
| 🟠 ORANGE | 火山活动增强，可能喷发 |
| 🔴 RED | 喷发进行中或即将喷发 |

## 🏗️ 技术架构

```
┌─────────────────────────────────────────┐
│   MCP Client (Claude / WorkBuddy)       │
└───────────────┬─────────────────────────┘
                │ stdio
┌───────────────▼─────────────────────────┐
│        Volcano Monitor MCP Server       │
├─────────────────────────────────────────┤
│  Tools:                                 │
│  - get_volcano_alerts                   │
│  - get_volcano_info                     │
│  - list_monitoring_sources              │
├─────────────────────────────────────────┤
│  Data Sources:                          │
│  ├── Smithsonian GVP                    │
│  ├── JMA (Japan)                        │
│  ├── PVMBG (Indonesia)                  │
│  ├── PHIVOLCS (Philippines)             │
│  ├── USGS (USA)                         │
│  ├── GeoNet (New Zealand)               │
│  ├── KVERT (Russia)                     │
│  ├── SERNAGEOMIN (Chile)                │
│  └── Tokyo VAAC                         │
└─────────────────────────────────────────┘
```

## 🔧 环境要求

- Node.js >= 18.0.0
- 网络可访问各数据源官网

## 📝 注意事项

⚠️ **重要**: 本服务提供的信息仅供参考。如需做出重要决策（如旅行计划），请以当地官方发布的信息为准。

## 📄 License

MIT
