import type { CatalogSection } from "../../catalog"

export const manifest: CatalogSection<"manifest"> = {
  "manifest.description": "Organiza tus pestañas en espacios desde el panel lateral",
  "manifest.command.openSidePanel": "Abrir el panel lateral",
  "manifest.command.openSpotlight":
    "Abrir la paleta de comandos para buscar pestañas, elementos fijados y espacios",
  "manifest.command.openTabSwitcher":
    "Abrir el selector de pestañas para cambiar entre las recientes",
  "manifest.command.editCurrentUrl":
    "Editar la dirección de la pestaña activa en la paleta de comandos y abrir lo elegido en esa pestaña",
  "manifest.command.copyUrl":
    "Copiar la URL de la pestaña activa (actívalo en los ajustes de Katip)",
  "manifest.command.copyMarkdownLink":
    "Copiar la URL de la pestaña activa como enlace Markdown (actívalo en los ajustes de Katip)",
  "manifest.command.togglePin": "Fijar o dejar de fijar la pestaña activa",
  "manifest.command.nextTabInSpace": "Ir a la siguiente pestaña del espacio",
  "manifest.command.previousTabInSpace": "Ir a la pestaña anterior del espacio",
}
