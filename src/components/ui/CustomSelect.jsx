import { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Check, Search, X } from 'lucide-react'

export default function CustomSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Seleccionar…',
  searchable,
  icon: Icon,
  disabled = false,
  required = false,
  name,
  className = '',
  dropdownClassName = '',
  compact = false,
  align = 'left',
  id
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [coords, setCoords] = useState(null)
  const containerRef = useRef(null)
  const popoverRef = useRef(null)
  const searchInputRef = useRef(null)

  // Normalize options to [{ value, label, sublabel, badge }]
  const normalizedOptions = options.map((opt) => {
    if (opt && typeof opt === 'object') {
      return {
        value: String(opt.value ?? ''),
        label: opt.label ?? opt.name ?? String(opt.value ?? ''),
        sublabel: opt.sublabel ?? '',
        badge: opt.badge ?? '',
        disabled: Boolean(opt.disabled)
      }
    }
    return {
      value: String(opt ?? ''),
      label: String(opt ?? ''),
      sublabel: '',
      badge: '',
      disabled: false
    }
  })

  // Determine if search should be enabled (auto-enable if > 6 options or explicitly searchable)
  const isSearchable = searchable !== undefined ? searchable : normalizedOptions.length > 6

  // Find currently selected option
  const selectedOption = normalizedOptions.find(
    (o) => String(o.value) === String(value ?? '')
  )

  // Filter options by search term
  const filteredOptions = normalizedOptions.filter((opt) => {
    if (!searchTerm.trim()) return true
    const term = searchTerm.toLowerCase()
    return (
      opt.label.toLowerCase().includes(term) ||
      opt.sublabel.toLowerCase().includes(term) ||
      opt.badge.toLowerCase().includes(term)
    )
  })

  // Calculate fixed portal coordinates so dropdowns never clip inside overflow-hidden tables/cards
  const updatePosition = useCallback(() => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const viewportW = window.innerWidth
    const viewportH = window.innerHeight
    const minWidth = compact ? 180 : 210
    const width = Math.min(Math.max(rect.width, minWidth), viewportW - 16)

    let left = align === 'right' ? rect.right - width : rect.left
    if (left + width > viewportW - 8) left = viewportW - width - 8
    if (left < 8) left = 8

    const spaceBelow = viewportH - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow
    const maxHeight = Math.min(320, Math.max(160, openUpward ? spaceAbove : spaceBelow))

    setCoords({
      left,
      width,
      maxHeight,
      openUpward,
      top: openUpward ? undefined : rect.bottom + 6,
      bottom: openUpward ? viewportH - rect.top + 6 : undefined,
    })
  }, [align, compact])

  useEffect(() => {
    if (!isOpen) return
    updatePosition()
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [isOpen, updatePosition])

  // Handle click outside to close dropdown
  useEffect(() => {
    if (!isOpen) return
    const handleClickOutside = (e) => {
      const inContainer = containerRef.current && containerRef.current.contains(e.target)
      const inPopover = popoverRef.current && popoverRef.current.contains(e.target)
      if (!inContainer && !inPopover) {
        setIsOpen(false)
        setSearchTerm('')
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false)
        setSearchTerm('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  // Focus search input when opened
  useEffect(() => {
    if (isOpen && isSearchable && searchInputRef.current) {
      setTimeout(() => {
        searchInputRef.current?.focus()
      }, 50)
    }
  }, [isOpen, isSearchable])

  function handleSelect(val) {
    if (disabled) return
    setIsOpen(false)
    setSearchTerm('')

    if (typeof onChange === 'function') {
      // Create synthetic event for compatibility with (e) => setVal(e.target.value)
      const syntheticEvent = {
        target: { value: val, name: name || id || '' },
        currentTarget: { value: val, name: name || id || '' },
        stopPropagation: () => {},
        preventDefault: () => {}
      }
      onChange(syntheticEvent)
    }
  }

  return (
    <div ref={containerRef} className="relative w-full text-left" id={id}>
      {/* Hidden input for form submission & required validation */}
      <input
        type="hidden"
        name={name}
        value={value ?? ''}
        required={required}
        disabled={disabled}
      />

      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setIsOpen((prev) => !prev)
        }}
        className={`w-full bg-slate-50/80 dark:bg-zinc-800/80 border flex items-center justify-between gap-2 transition-all cursor-pointer select-none outline-none text-left ${
          compact
            ? 'rounded-lg px-2.5 py-1 text-xs font-semibold'
            : 'rounded-xl px-3 py-2 text-xs sm:text-sm'
        } ${
          isOpen
            ? 'border-[#1B4FD8] ring-2 ring-[#1B4FD8]/15 bg-white dark:bg-zinc-900 shadow-sm'
            : 'border-slate-200/90 dark:border-zinc-700/90 hover:border-slate-300 dark:hover:border-zinc-600'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''} ${className}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {Icon && <Icon size={14} className="text-slate-400 dark:text-zinc-400 shrink-0" />}
          {selectedOption ? (
            <span className="text-slate-900 dark:text-white font-medium truncate block">
              {selectedOption.label}
            </span>
          ) : (
            <span className="text-slate-400 dark:text-zinc-500 truncate block">
              {placeholder}
            </span>
          )}
        </div>

        <ChevronDown
          size={15}
          className={`text-slate-400 transition-transform duration-200 shrink-0 ml-1 ${
            isOpen ? 'rotate-180 text-[#1B4FD8]' : ''
          }`}
        />
      </button>

      {/* Dropdown Popover (Portaled to document.body to avoid table/card overflow clipping) */}
      {isOpen && coords && typeof document !== 'undefined' && createPortal(
        <div
          ref={popoverRef}
          className={`fixed z-[9999] bg-white dark:bg-[#18181b] border border-slate-200 dark:border-zinc-700/90 rounded-2xl shadow-2xl overflow-hidden animate-fade-in flex flex-col ${dropdownClassName}`}
          style={{
            left: `${coords.left}px`,
            width: `${coords.width}px`,
            top: coords.top !== undefined ? `${coords.top}px` : undefined,
            bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
            maxHeight: `${coords.maxHeight}px`,
            boxShadow: '0 16px 36px -6px rgba(15, 23, 42, 0.24), 0 6px 14px -3px rgba(15, 23, 42, 0.12)'
          }}
        >
          {/* Optional Search Bar */}
          {isSearchable && (
            <div className="p-2 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/50 shrink-0">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar opción…"
                  className="w-full bg-white dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 rounded-lg pl-7 pr-7 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-[#1B4FD8] transition-colors"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Options List */}
          <div className="overflow-y-auto flex-1 p-1.5 space-y-0.5" role="listbox">
            {filteredOptions.length === 0 ? (
              <div className="py-4 px-3 text-center text-xs text-slate-400 dark:text-zinc-500">
                No se encontraron opciones
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = String(opt.value) === String(value ?? '')
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => handleSelect(opt.value)}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs sm:text-[13px] flex items-center justify-between gap-2 transition-colors cursor-pointer select-none ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/40 text-[#1B4FD8] dark:text-blue-300 font-bold'
                        : opt.disabled
                        ? 'opacity-40 cursor-not-allowed text-slate-400'
                        : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800/70'
                    }`}
                    role="option"
                    aria-selected={isSelected}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="block truncate leading-snug">
                        {opt.label}
                      </span>
                      {opt.sublabel && (
                        <span className="block text-[11px] font-normal text-slate-400 dark:text-zinc-400 truncate mt-0.5">
                          {opt.sublabel}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      {opt.badge && (
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400">
                          {opt.badge}
                        </span>
                      )}
                      {isSelected && (
                        <Check size={14} className="text-[#1B4FD8] dark:text-blue-400 shrink-0" strokeWidth={2.5} />
                      )}
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
