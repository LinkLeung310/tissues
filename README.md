# 要带纸巾吗？

查电影有没有刀子。支持中英文片名搜索、按结论筛选和分享影片详情。

[打开 GitHub Pages](https://linkleung310.github.io/tissues/)

本站由 GitHub Pages 直接发布仓库根目录。页面脚本和片库在浏览器中运行。开发时可用静态服务器预览，例如 `python -m http.server 4178 --bind 127.0.0.1`。

## 资料来源

含有新加坡资讯通信媒体发展局（IMDA）发布的 [Film Classification Database (2023 to 2025)](https://data.gov.sg/datasets/d_ee0231c767e05c37f61e01923df2e461/view) 数据，2026-11-29 从 data.gov.sg 获取，按 [Singapore Open Data Licence 1.0](https://data.gov.sg/open-data-licence) 整理。

刀子结论参考豆瓣含剧透长评。[`verdicts.js`](./verdicts.js) 记录每条结论所依据的影评编号，可拼接到 `https://movie.douban.com/review/` 查阅。资料不足的影片显示「待核对」。

匹配到的海报直接显示 [MoviePosterDB 的网页预览](https://movieposterdb.com/embed/docs)，并附对应海报来源链接。

## UI 动效

筛选动效和复制反馈改编自观默 UI Moments 的 [Leaf Tabs](https://github.com/guanmo-ai/ui-moments/blob/a82d4693aa965034e676f0abf3bd4fcbdac8243c/gallery/originals/index.html#L445) 与 [Copy Button](https://github.com/guanmo-ai/ui-moments/blob/a82d4693aa965034e676f0abf3bd4fcbdac8243c/gallery/originals/actions.html#L230)。[保留的 MIT 许可](./LICENSE-UI-MOMENTS.txt)。
