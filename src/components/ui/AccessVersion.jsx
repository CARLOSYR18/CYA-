// Identifica el archivo cargado en el dispositivo, incluso si una pestaña sigue abierta tras un despliegue.
const build = import.meta.url.match(/\/assets\/index-([\w-]+)\.js$/)?.[1]

export default function AccessVersion() {
  return (
    <small className="block text-center text-[11px] text-slate-500 dark:text-slate-400">
      Acceso 4{build && ` · ${build}`}
    </small>
  )
}
