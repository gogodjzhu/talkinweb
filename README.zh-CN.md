# TalkinWeb

中文 | [English](README.md)

TalkinWeb 是一个零依赖的小型即时聊天应用。分享房间 URL 即可聊天，支持文字、图片、回复和已读状态，不需要账号。

![TalkinWeb 截图](img/screenshot-01.png)

## 功能

- 基于 URL 的聊天室，浏览器本地生成匿名身份。
- 支持文字、图片、回复、已读状态和清空记录。
- 聊天记录以明文 JSON 保存，房间闲置后自动清理。

## 本地运行

```bash
npm start
```

打开 `http://localhost:3000`。访问根路径会自动创建新房间。

## Docker运行

```bash
docker run -d \
  --name talkinweb \
  --restart unless-stopped \
  -p 3000:3000 \
  -v talkinweb-data:/app/data \
  djzhu/talkinweb:latest
```

## 配置

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | HTTP 服务端口 |
| `CHAT_DATA_DIR` | `./data` | 聊天记录保存目录 |
| `CHAT_RETENTION_MS` | `1800000` | 房间闲置多久后清空记录 |
| `CHAT_SWEEP_MS` | `60000` | 自动清理任务间隔 |
| `CHAT_MAX_BODY_BYTES` | `12582912` | 单次请求最大体积 |

## 数据

房间记录以明文 JSON 保存在 `data/rooms/`，Docker 内路径是 `/app/data/rooms/`。
如果希望容器替换后保留记录，请挂载 `/app/data`。

## 注意

- 知道房间 URL 的人都可以进入。
- 消息和图片会以明文保存在服务端。
- TalkinWeb 更适合内网、临时协作或可信环境。
- 生产环境建议放在反向代理后面，并限制访问范围。

## 许可证

MIT，见 [LICENSE](LICENSE)。
