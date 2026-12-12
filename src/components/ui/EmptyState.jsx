export default function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      {Icon && (
        <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-950 flex items-center justify-center mb-4">
          <Icon size={22} strokeWidth={1.7} className="text-teal-700 dark:text-teal-300" />
        </div>
      )}
      <p className="font-display font-semibold text-ink-primary text-base">{title}</p>
      {description && (
        <p className="text-sm text-ink-muted mt-1.5 max-w-xs leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
