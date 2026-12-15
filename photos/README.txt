把你的回忆照片放在这个目录里（支持 jpg / jpeg / png / webp）。

然后在 src/config.js 的 photos 数组中填写，例如：

{
  src: 'photos/2026-spring.jpg',
  date: '2026.04.06',
  title: '春天来看海',
  text: '……',
}

· 路径不要以 / 开头（构建后会自动按站点根目录或 GitHub Pages 子目录解析）。
· 图片会按原始宽高比完整展示（contain + 模糊背景），不会拉伸变形。
· src 留空或图片加载失败时会自动使用内置示例图。
· 也可以在页面底部「回忆收藏」里直接上传照片，保存在浏览器本地。
