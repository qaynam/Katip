import type { CatalogSection } from "../../catalog"

export const manifest: CatalogSection<"manifest"> = {
  "manifest.description": "在侧边栏中按空间整理标签页",
  "manifest.command.openSidePanel": "打开侧边栏",
  "manifest.command.openSpotlight": "打开命令面板，搜索标签页、固定项和空间",
  "manifest.command.openTabSwitcher": "打开标签页切换器，在最近的标签页之间切换",
  "manifest.command.editCurrentUrl": "在命令面板中编辑当前标签页的地址，并在该标签页中打开所选内容",
  "manifest.command.copyUrl": "复制当前标签页的网址（需在 Katip 设置中开启）",
  "manifest.command.copyMarkdownLink":
    "以 Markdown 链接复制当前标签页的网址（需在 Katip 设置中开启）",
  "manifest.command.togglePin": "固定或取消固定当前标签页",
  "manifest.command.nextTabInSpace": "切换到空间中的下一个标签页",
  "manifest.command.previousTabInSpace": "切换到空间中的上一个标签页",
}
