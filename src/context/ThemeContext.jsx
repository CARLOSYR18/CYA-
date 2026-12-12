import { createContext, useContext, useEffect, useState } from 'react'
import { useAuth } from './AuthContext'

const ThemeContext = createContext()

export function ThemeProvider({ children }) {
  const { user } = useAuth()
  const key = user ? 'theme:' + user.id : 'theme'
  const [choice, setChoice] = useState(null)
  function readTheme() {
    try {
      const saved = localStorage.getItem(key)
      if (saved === 'dark' || saved === 'light') return saved
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    } catch {
      return 'light'
    }
  }
  const theme = choice?.key === key ? choice.theme : readTheme()
  const setTheme = value => setChoice({ key, theme: typeof value === 'function' ? value(theme) : value })

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
    try {
      localStorage.setItem(key, theme)
    } catch (e) {
      console.warn('No se pudo guardar tema en localStorage:', e)
    }
  }, [key, theme])

  const toggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'))
  }

  const isDark = theme === 'dark'

  return (
    <ThemeContext.Provider value={{ theme, isDark, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    // Fallback if used outside provider
    const isDark = document.documentElement.classList.contains('dark')
    return {
      theme: isDark ? 'dark' : 'light',
      isDark,
      toggleTheme: () => {
        const next = !isDark
        document.documentElement.classList.toggle('dark', next)
        try { localStorage.setItem('theme', next ? 'dark' : 'light') } catch {}
      }
    }
  }
  return context
}
