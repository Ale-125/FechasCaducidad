"use client"

import type React from "react"

import { useState, useEffect, useMemo, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Progress } from "@/components/ui/progress"
import {
  Trash2,
  Plus,
  Calendar,
  Clock,
  Edit,
  Search,
  Filter,
  ArrowUpDown,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Timer,
  Crown,
  Moon,
  Sun,
  Package,
  Download,
  Upload,
  FileText,
  CalendarDays,
  RotateCcw,
  Sparkles,
  Star,
} from "lucide-react"

interface Product {
  id: string
  name: string
  openDate: string
  shelfLifeDays: number
  expirationDate: string
  category?: string
}

// --- Política de frescura (ajustable para la empresa) ---
const EXPIRING_SOON_DAYS = 2; // por ejemplo, alertar cuando queden 2 días
const URGENT_DAYS = 1;        // alerta crítica cuando queda 1 día o menos

// Referencia para almacenar identificadores de temporizadores de notificación. Esto
// evita que múltiples notificaciones se acumulen si la lista de productos cambia.
const notificationTimersRef = typeof window !== "undefined" ? (window as any).__notificationTimersRef ?? ((window as any).__notificationTimersRef = { timers: [] as number[] }) : { timers: [] as number[] }

// --- Utilidades de fecha seguras en UTC (evitan errores por huso horario/DST) ---
const toUTCDate = (yyyy: number, mm: number, dd: number) => new Date(Date.UTC(yyyy, mm, dd));
const parseISOToUTC = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return toUTCDate(y, (m - 1), d);
};
const todayUTC = () => {
  const now = new Date();
  return toUTCDate(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
};

const categories = [
  { id: "lacteos", name: "Lácteos", icon: "🥛", color: "bg-blue-500" },
  { id: "carnes", name: "Carnes", icon: "🥩", color: "bg-red-500" },
  { id: "frutas", name: "Frutas y Verduras", icon: "🍎", color: "bg-green-500" },
  { id: "medicinas", name: "Medicinas", icon: "💊", color: "bg-purple-500" },
  { id: "bebidas", name: "Bebidas", icon: "🥤", color: "bg-orange-500" },
  { id: "preparada", name: "Comida Preparada", icon: "🍽️", color: "bg-yellow-500" },
  { id: "otros", name: "Otros", icon: "📦", color: "bg-gray-500" },
]

export default function ProductCountdownApp() {
  const [products, setProducts] = useState<Product[]>([])
  const [newProduct, setNewProduct] = useState({
    name: "",
    openDate: "",
    shelfLifeDays: "",
    category: "otros",
  })
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [sortBy, setSortBy] = useState("expiration")
  const [isDarkMode, setIsDarkMode] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  /**
   * Programa notificaciones locales para todos los productos actuales. Utiliza
   * la API de Notificaciones del navegador para alertar al usuario cuando un
   * producto está por caducar. Se ejecuta cada vez que cambia la lista de
   * productos. Las notificaciones se programan a los umbrales definidos por
   * EXPIRING_SOON_DAYS y URGENT_DAYS. Si el navegador no soporta
   * notificaciones o si el usuario no concede permiso, este método no hace
   * nada.
   */
  const scheduleAllNotifications = () => {
    if (typeof window === "undefined" || !("Notification" in window)) return
    // Borrar temporizadores previos
    notificationTimersRef.timers.forEach((timerId: number) => {
      clearTimeout(timerId)
    })
    notificationTimersRef.timers = []

    // Solicitar permiso una vez
    Notification.requestPermission().then((permission) => {
      if (permission !== "granted") return
      // Programar notificaciones para cada producto
      products.forEach((product) => {
        // Analiza la fecha de caducidad en UTC
        const [y, m, d] = product.expirationDate.split("-").map(Number)
        const expirationDateUTC = new Date(Date.UTC(y, m - 1, d))
        const now = new Date()
        // Función auxiliar para programar notificación a un número de días antes
        const programarAviso = (diasAntes: number) => {
          const objetivo = new Date(expirationDateUTC.getTime() - diasAntes * 24 * 60 * 60 * 1000)
          const retraso = objetivo.getTime() - now.getTime()
          if (retraso > 0) {
            const timerId = window.setTimeout(() => {
              const remaining = getValidDaysRemaining(product)
              let body = ""
              if (remaining <= 0) {
                body = `El producto '${product.name}' ha caducado.`
              } else if (remaining === 1) {
                body = `El producto '${product.name}' caduca hoy.`
              } else {
                body = `El producto '${product.name}' caducará en ${remaining} días.`
              }
              try {
                new Notification("Recordatorio de caducidad", {
                  body,
                })
              } catch (e) {
                // Algunos navegadores requieren mostrar notificaciones a través de service workers.
                console.error("No se pudo mostrar la notificación:", e)
              }
            }, retraso)
            notificationTimersRef.timers.push(timerId)
          }
        }
        // Programar avisos para cada umbral
        programarAviso(EXPIRING_SOON_DAYS)
        programarAviso(URGENT_DAYS)
      })
    })
  }

  useEffect(() => {
    // Cargar productos almacenados si existen
    try {
      const saved = localStorage.getItem("products")
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) setProducts(parsed)
      }
    } catch {}

    const savedTheme = localStorage.getItem("theme")
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches
    setIsDarkMode(savedTheme === "dark" || (!savedTheme && prefersDark))
  }, [])

  useEffect(() => {
    localStorage.setItem("products", JSON.stringify(products))
    // Reprogramar notificaciones al modificar la lista de productos
    scheduleAllNotifications()
  }, [products])

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add("dark")
    } else {
      document.documentElement.classList.remove("dark")
    }
    localStorage.setItem("theme", isDarkMode ? "dark" : "light")
  }, [isDarkMode])

  const toggleTheme = () => {
    setIsDarkMode(!isDarkMode)
  }

  const calculateExpirationDate = (openDate: string, shelfLifeDays: number): string => {
    const [year, month, day] = openDate.split("-").map(Number)
    // Fecha de apertura en UTC
    const open = toUTCDate(year, month - 1, day)
    // Inclusivo: si shelfLifeDays=5 y abres el 17, últimos día válido = 21
    const expiration = new Date(open.getTime())
    expiration.setUTCDate(expiration.getUTCDate() + (shelfLifeDays - 1))
    // Formateo YYYY-MM-DD en UTC
    const yyyy = expiration.getUTCFullYear()
    const mm = String(expiration.getUTCMonth() + 1).padStart(2, "0")
    const dd = String(expiration.getUTCDate()).padStart(2, "0")
    return `${yyyy}-${mm}-${dd}`
  }

  const getDaysRemaining = (expirationDate: string): number => {
    const today = todayUTC()
    const exp = parseISOToUTC(expirationDate)
    const diffMs = exp.getTime() - today.getTime()
    // ceil para contar el día actual si aún no ha caducado
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24))
  }

  const getValidDaysRemaining = (product: Product): number => {
    const today = todayUTC()
    const exp = parseISOToUTC(product.expirationDate)
    const diffMs = exp.getTime() - today.getTime()
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24)) + 1 // +1 incluye hoy si sigue válido
    return Math.max(0, diffDays)
  }

  const getStatusColor = (validDaysRemaining: number): string => {
    if (validDaysRemaining <= 0) return "bg-red-600 text-white border-red-500 shadow-red-600/30"
    if (validDaysRemaining <= URGENT_DAYS) return "bg-orange-600 text-white border-orange-500 shadow-orange-600/30"
    if (validDaysRemaining <= EXPIRING_SOON_DAYS) return "bg-yellow-600 text-white border-yellow-500 shadow-yellow-600/30"
    return "bg-green-700 text-white border-green-600 shadow-green-700/30"
  }

  const getStatusIcon = (validDaysRemaining: number) => {
    if (validDaysRemaining <= 0) return <XCircle className="h-4 w-4" />
    if (validDaysRemaining <= URGENT_DAYS) return <AlertTriangle className="h-4 w-4" />
    if (validDaysRemaining <= EXPIRING_SOON_DAYS) return <Timer className="h-4 w-4" />
    return <CheckCircle className="h-4 w-4" />
  }

  const getStatusText = (validDaysRemaining: number): string => {
    if (validDaysRemaining <= 0) return "Caducado"
    if (validDaysRemaining === URGENT_DAYS) return "Caduca hoy"
    return `${validDaysRemaining} días válidos`
  }

  const getProgressValue = (product: Product): number => {
    const totalDays = product.shelfLifeDays
    const validDaysRemaining = getValidDaysRemaining(product)
    const daysUsed = totalDays - validDaysRemaining
    return Math.max(0, Math.min(100, (daysUsed / totalDays) * 100))
  }

  const getProgressColor = (validDaysRemaining: number): string => {
    if (validDaysRemaining <= 0) return "bg-red-600"
    if (validDaysRemaining <= 1) return "bg-orange-600"
    if (validDaysRemaining <= 2) return "bg-yellow-600"
    return "bg-green-700"
  }

  const getCardBorderStyle = (validDaysRemaining: number): string => {
    const baseStyle = "border-l-4 shadow-lg transition-all duration-300 hover:scale-[1.02] animate-fade-in"
    if (validDaysRemaining <= 0)
      return `${baseStyle} border-l-red-600 shadow-red-600/20 hover:shadow-red-600/30 bg-gradient-to-br from-red-50/30 via-card to-card`
    if (validDaysRemaining <= 1)
      return `${baseStyle} border-l-orange-600 shadow-orange-600/20 hover:shadow-orange-600/30 bg-gradient-to-br from-orange-50/30 via-card to-card`
    if (validDaysRemaining <= 2)
      return `${baseStyle} border-l-yellow-600 shadow-yellow-600/20 hover:shadow-yellow-600/30 bg-gradient-to-br from-yellow-50/30 via-card to-card`
    return `${baseStyle} border-l-green-700 shadow-green-700/20 hover:shadow-green-700/30 bg-gradient-to-br from-green-50/30 via-card to-card`
  }

  const clearAllData = () => {
    const confirmClear = window.confirm(
      "¿Estás seguro de que quieres eliminar todos los productos?\n\nEsta acción no se puede deshacer.",
    )
    if (confirmClear) {
      setProducts([])
      localStorage.removeItem("products")
    }
  }

  const getTodayDate = (): string => {
    const today = new Date()
    return today.toISOString().split("T")[0]
  }

  const addProduct = () => {
    if (!newProduct.name || !newProduct.openDate || !newProduct.shelfLifeDays) {
      return
    }

    const shelfLifeDays = Number.parseInt(newProduct.shelfLifeDays)
    const expirationDate = calculateExpirationDate(newProduct.openDate, shelfLifeDays)

    const product: Product = {
      id: Date.now().toString(),
      name: newProduct.name,
      openDate: newProduct.openDate,
      shelfLifeDays,
      expirationDate,
      category: newProduct.category, // Agregando categoría al producto
    }

    setProducts([...products, product])
    setNewProduct({ name: "", openDate: "", shelfLifeDays: "", category: "otros" })
  }

  const startEditProduct = (product: Product) => {
    setEditingProduct({ ...product }) // Crear copia para evitar modificaciones accidentales
  }

  const saveEditProduct = () => {
    if (!editingProduct) return

    const updatedExpirationDate = calculateExpirationDate(editingProduct.openDate, editingProduct.shelfLifeDays)

    const updatedProduct = {
      ...editingProduct,
      expirationDate: updatedExpirationDate,
    }

    setProducts(products.map((p) => (p.id === editingProduct.id ? updatedProduct : p)))
    setEditingProduct(null)
  }

  const cancelEdit = () => {
    setEditingProduct(null)
  }

  const removeProduct = (id: string) => {
    setProducts(products.filter((product) => product.id !== id))
  }

  const formatDate = (dateString: string): string => {
    const [year, month, day] = dateString.split("-").map(Number)
    const date = new Date(year, month - 1, day)
    return date.toLocaleDateString("es-ES", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
  }

  const formatDateWithDay = (dateString: string): string => {
    const [year, month, day] = dateString.split("-").map(Number)
    const date = new Date(year, month - 1, day)
    return date.toLocaleDateString("es-ES", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    })
  }

  const getProductTimeline = (product: Product): string => {
    const [year, month, day] = product.expirationDate.split("-").map(Number)
    const expirationDate = new Date(year, month - 1, day)
    const actualExpiryDate = new Date(expirationDate)
    actualExpiryDate.setDate(expirationDate.getDate() + 1)

    const expiryYear = actualExpiryDate.getFullYear()
    const expiryMonth = String(actualExpiryDate.getMonth() + 1).padStart(2, "0")
    const expiryDay = String(actualExpiryDate.getDate()).padStart(2, "0")
    const expiryDateString = `${expiryYear}-${expiryMonth}-${expiryDay}`

    return `Se abrió: ${formatDate(product.openDate)} → Válido hasta: ${formatDate(product.expirationDate)} → Caduca: ${formatDate(expiryDateString)}`
  }

  const getCategoryInfo = (categoryId: string) => {
    return categories.find((cat) => cat.id === categoryId) || categories.find((cat) => cat.id === "otros")!
  }

  const exportToPDF = async () => {
    // Importar jsPDF dinámicamente
    const { jsPDF } = await import("jspdf")

    const doc = new jsPDF()
    const pageWidth = doc.internal.pageSize.width
    const pageHeight = doc.internal.pageSize.height

    // Colores Häagen-Dazs
    const burgundy = [139, 69, 19] // Rojo vino
    const gold = [255, 215, 0] // Dorado
    const darkBurgundy = [101, 67, 33] // Rojo vino oscuro
    const cream = [255, 248, 220] // Crema

    // Fondo elegante
    doc.setFillColor(...cream)
    doc.rect(0, 0, pageWidth, pageHeight, "F")

    // Header con gradiente simulado
    doc.setFillColor(...burgundy)
    doc.rect(0, 0, pageWidth, 40, "F")

    // Título principal
    doc.setTextColor(255, 255, 255)
    doc.setFontSize(24)
    doc.setFont("helvetica", "bold")
    doc.text("Häagen-Dazs", pageWidth / 2, 20, { align: "center" })

    doc.setFontSize(16)
    doc.setFont("helvetica", "normal")
    doc.text("Control de Productos Premium", pageWidth / 2, 30, { align: "center" })

    // Información del reporte
    doc.setTextColor(...darkBurgundy)
    doc.setFontSize(12)
    doc.setFont("helvetica", "normal")
    const reportDate = new Date().toLocaleDateString("es-ES", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    })
    doc.text(`Reporte generado: ${reportDate}`, 20, 55)
    doc.text(`Total de productos: ${products.length}`, 20, 65)

    // Estadísticas
    doc.setFillColor(...gold)
    doc.rect(20, 75, pageWidth - 40, 25, "F")

    doc.setTextColor(...darkBurgundy)
    doc.setFontSize(11)
    doc.setFont("helvetica", "bold")
    doc.text(
      `Frescos: ${counts.fresh} | Por caducar: ${counts.expiring} | Caducados: ${counts.expired}`,
      pageWidth / 2,
      90,
      { align: "center" },
    )

    let yPosition = 120

    // Headers de tabla
    doc.setFillColor(...burgundy)
    doc.rect(20, yPosition - 10, pageWidth - 40, 15, "F")

    doc.setTextColor(255, 255, 255)
    doc.setFontSize(10)
    doc.setFont("helvetica", "bold")
    doc.text("Producto", 25, yPosition - 2)
    doc.text("Categoría", 80, yPosition - 2)
    doc.text("Abierto", 120, yPosition - 2)
    doc.text("Caduca", 150, yPosition - 2)
    doc.text("Estado", 180, yPosition - 2)

    yPosition += 10

    // Productos
    products.forEach((product, index) => {
      if (yPosition > pageHeight - 30) {
        doc.addPage()
        yPosition = 30
      }

      const validDaysRemaining = getValidDaysRemaining(product)
      const categoryInfo = getCategoryInfo(product.category || "otros")

      // Fila alternada
      if (index % 2 === 0) {
        doc.setFillColor(250, 250, 250)
        doc.rect(20, yPosition - 8, pageWidth - 40, 12, "F")
      }

      // Color del estado
      let statusColor = [34, 197, 94] // Verde
      let statusText = `${validDaysRemaining} días`

      if (validDaysRemaining <= 0) {
        statusColor = [239, 68, 68] // Rojo
        statusText = "Caducado"
      } else if (validDaysRemaining <= 1) {
        statusColor = [249, 115, 22] // Naranja
        statusText = "Crítico"
      } else if (validDaysRemaining <= 2) {
        statusColor = [234, 179, 8] // Amarillo
        statusText = "Alerta"
      }

      doc.setTextColor(...darkBurgundy)
      doc.setFontSize(9)
      doc.setFont("helvetica", "normal")

      // Truncar texto si es muy largo
      const truncatedName = product.name.length > 15 ? product.name.substring(0, 15) + "..." : product.name

      doc.text(truncatedName, 25, yPosition)
      doc.text(categoryInfo.name, 80, yPosition)
      doc.text(formatDate(product.openDate), 120, yPosition)
      doc.text(formatDate(product.expirationDate), 150, yPosition)

      // Estado con color
      doc.setTextColor(...statusColor)
      doc.setFont("helvetica", "bold")
      doc.text(statusText, 180, yPosition)

      yPosition += 12
    })

    // Footer elegante
    doc.setFillColor(...burgundy)
    doc.rect(0, pageHeight - 20, pageWidth, 20, "F")

    doc.setTextColor(255, 255, 255)
    doc.setFontSize(8)
    doc.setFont("helvetica", "italic")
    doc.text("Häagen-Dazs Premium Product Management System", pageWidth / 2, pageHeight - 10, { align: "center" })

    // Guardar PDF
    const fileName = `haagen-dazs-productos-${new Date().toISOString().split("T")[0]}.pdf`
    doc.save(fileName)
  }

  const filteredAndSortedProducts = useMemo(() => {
    const filtered = products.filter((product) => {
      const matchesSearch = product.name.toLowerCase().includes(searchTerm.toLowerCase())
      const matchesCategory = categoryFilter === "all" || product.category === categoryFilter

      if (!matchesSearch || !matchesCategory) return false

      if (statusFilter === "all") return true

      const validDaysRemaining = getValidDaysRemaining(product)

      switch (statusFilter) {
        case "fresh":
          return validDaysRemaining > 2
        case "expiring":
          return validDaysRemaining > 0 && validDaysRemaining <= EXPIRING_SOON_DAYS
        case "expired":
          return validDaysRemaining <= 0
        default:
          return true
      }
    })

    // Sort products
    filtered.sort((a, b) => {
      switch (sortBy) {
        case "expiration":
          return new Date(a.expirationDate).getTime() - new Date(b.expirationDate).getTime()
        case "name":
          return a.name.localeCompare(b.name)
        case "openDate":
          return new Date(b.openDate).getTime() - new Date(a.openDate).getTime()
        case "daysRemaining":
          return getValidDaysRemaining(a) - getValidDaysRemaining(b)
        case "category":
          return a.category?.localeCompare(b.category || "") || 0
        default:
          return 0
      }
    })

    return filtered
  }, [products, searchTerm, statusFilter, categoryFilter, sortBy])

  const getFilterCounts = () => {
    const fresh = products.filter((p) => getValidDaysRemaining(p) > 2).length
    const expiring = products.filter((p) => {
      const days = getValidDaysRemaining(p)
      return days > 0 && days <= 2
    }).length
    const expired = products.filter((p) => getValidDaysRemaining(p) <= 0).length

    return { fresh, expiring, expired, total: products.length }
  }

  const counts = getFilterCounts()

  const exportData = () => {
    const dataToExport = {
      version: "1.0",
      exportDate: new Date().toISOString(),
      products: products,
      totalProducts: products.length,
    }

    const dataStr = JSON.stringify(dataToExport, null, 2)
    const dataBlob = new Blob([dataStr], { type: "application/json" })

    const url = URL.createObjectURL(dataBlob)
    const link = document.createElement("a")
    link.href = url
    link.download = `haagen-dazs-productos-${new Date().toISOString().split("T")[0]}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const importData = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string
        const importedData = JSON.parse(content)

        // Validar estructura de datos
        if (!importedData.products || !Array.isArray(importedData.products)) {
          alert("Archivo inválido: No se encontraron productos válidos")
          return
        }

        // Validar cada producto
        const validProducts: Product[] = []
        for (const product of importedData.products) {
          if (
            product.name &&
            product.openDate &&
            typeof product.shelfLifeDays === "number" &&
            product.shelfLifeDays > 0
          ) {
            // Recalcular fecha de caducidad para asegurar consistencia
            const expirationDate = calculateExpirationDate(product.openDate, product.shelfLifeDays)
            validProducts.push({
              id: product.id || Date.now().toString() + Math.random().toString(36).substr(2, 9),
              name: product.name,
              openDate: product.openDate,
              shelfLifeDays: product.shelfLifeDays,
              expirationDate,
              category: product.category || "otros",
            })
          }
        }

        if (validProducts.length === 0) {
          alert("No se encontraron productos válidos en el archivo")
          return
        }

        // Confirmar importación
        const confirmImport = window.confirm(
          `¿Deseas importar ${validProducts.length} producto${validProducts.length !== 1 ? "s" : ""}?\n\n` +
            `Esto ${products.length > 0 ? "agregará los productos a tu lista actual" : "creará una nueva lista de productos"}.`,
        )

        if (confirmImport) {
          // Combinar productos existentes con importados, evitando duplicados por nombre y fecha
          const existingProductKeys = new Set(products.map((p) => `${p.name.toLowerCase()}-${p.openDate}`))

          const newProducts = validProducts.filter(
            (p) => !existingProductKeys.has(`${p.name.toLowerCase()}-${p.openDate}`),
          )

          setProducts([...products, ...newProducts])

          alert(
            `Importación exitosa!\n\n` +
              `• ${newProducts.length} producto${newProducts.length !== 1 ? "s" : ""} importado${newProducts.length !== 1 ? "s" : ""}\n` +
              `• ${validProducts.length - newProducts.length} producto${validProducts.length - newProducts.length !== 1 ? "s" : ""} omitido${validProducts.length - newProducts.length !== 1 ? "s" : ""} (duplicado${validProducts.length - newProducts.length !== 1 ? "s" : ""})`,
          )
        }
      } catch (error) {
        alert("Error al leer el archivo: Formato inválido")
        console.error("Import error:", error)
      }
    }

    reader.readAsText(file)
    // Limpiar input para permitir reimportar el mismo archivo
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

  const triggerFileInput = () => {
    fileInputRef.current?.click()
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-primary/5 p-4 transition-colors duration-300">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="text-center space-y-6 animate-slide-up">
          <div className="flex items-center justify-between mb-6">
            <div className="flex-1" />
            <div className="flex gap-3">
              {products.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={clearAllData}
                  className="glow-premium-subtle border-red-300 hover:border-red-500 text-red-600 hover:text-red-700 bg-transparent hover:bg-red-50/50 transition-all duration-200"
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={toggleTheme}
                className="glow-premium-subtle border-primary/30 hover:border-primary/50 bg-transparent hover:bg-primary/5 transition-all duration-200"
              >
                {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="relative">
            <div className="absolute inset-0 bg-gradient-to-r from-primary/20 via-secondary/20 to-primary/20 blur-3xl -z-10 animate-pulse" />
            <h1 className="text-6xl font-bold text-primary glow-premium flex items-center justify-center gap-6 mb-4">
              <div className="relative">
                <Crown className="h-12 w-12 text-secondary animate-bounce" />
                <Sparkles className="h-4 w-4 text-gold absolute -top-1 -right-1 animate-pulse" />
              </div>
              Häagen-Dazs Premium
              <div className="relative">
                <Crown className="h-12 w-12 text-secondary animate-bounce" style={{ animationDelay: "0.5s" }} />
                <Star
                  className="h-4 w-4 text-gold absolute -top-1 -right-1 animate-pulse"
                  style={{ animationDelay: "0.3s" }}
                />
              </div>
            </h1>
            <p className="text-2xl font-semibold text-secondary glow-premium-subtle">Control de Productos de Lujo</p>
          </div>

          <p className="text-muted-foreground text-xl font-medium max-w-2xl mx-auto">
            Gestiona la frescura de tus productos premium con la elegancia y precisión que merece la marca más exclusiva
          </p>

          {products.length > 0 && (
            <div className="flex items-center justify-center gap-6 mt-8">
              <div className="flex items-center gap-3 px-6 py-3 rounded-full bg-gradient-to-r from-primary/10 to-secondary/10 border border-primary/20 glow-premium-subtle">
                <Package className="h-5 w-5 text-primary" />
                <span className="text-lg font-bold text-primary">{products.length}</span>
                <span className="text-sm font-medium text-primary">productos premium</span>
              </div>
            </div>
          )}
        </div>

        <Card className="border-2 border-primary/20 glow-premium bg-gradient-to-br from-card via-card to-primary/5 animate-slide-up shadow-2xl">
          <CardHeader className="pb-6">
            <CardTitle className="flex items-center gap-4 text-primary glow-premium-subtle text-2xl">
              <div className="p-3 rounded-xl bg-gradient-to-br from-primary/10 to-secondary/10 border border-primary/20 glow-premium-subtle">
                <Plus className="h-6 w-6" />
              </div>
              Registrar Producto Premium
            </CardTitle>
            <CardDescription className="text-lg">
              Añade un nuevo producto con todos sus detalles para un control preciso de frescura
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="space-y-3">
                <Label htmlFor="productName" className="text-primary font-bold text-sm">
                  Nombre del Producto
                </Label>
                <Input
                  id="productName"
                  placeholder="ej. Leche entera premium"
                  value={newProduct.name}
                  onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                  className="border-primary/30 focus:border-primary glow-premium-subtle h-12 text-base font-medium"
                />
              </div>

              <div className="space-y-3">
                <Label htmlFor="category" className="text-primary font-bold text-sm">
                  Categoría
                </Label>
                <Select
                  value={newProduct.category}
                  onValueChange={(value) => setNewProduct({ ...newProduct, category: value })}
                >
                  <SelectTrigger className="border-primary/30 focus:border-primary glow-premium-subtle h-12">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="border-primary/30">
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        <div className="flex items-center gap-2">
                          <span>{category.icon}</span>
                          <span>{category.name}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-3">
                <Label htmlFor="openDate" className="text-primary font-bold text-sm">
                  Fecha de Apertura
                </Label>
                <div className="relative">
                  <Input
                    id="openDate"
                    type="date"
                    value={newProduct.openDate}
                    onChange={(e) => setNewProduct({ ...newProduct, openDate: e.target.value })}
                    className="border-primary/30 focus:border-primary glow-premium-subtle h-12 text-base"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setNewProduct({ ...newProduct, openDate: getTodayDate() })}
                    className="absolute right-2 top-1/2 transform -translate-y-1/2 text-xs text-primary hover:text-primary/80 font-semibold"
                  >
                    Hoy
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                <Label htmlFor="shelfLife" className="text-primary font-bold text-sm">
                  Días de Vida Útil
                </Label>
                <Input
                  id="shelfLife"
                  type="number"
                  placeholder="ej. 5"
                  min="1"
                  value={newProduct.shelfLifeDays}
                  onChange={(e) => setNewProduct({ ...newProduct, shelfLifeDays: e.target.value })}
                  className="border-primary/30 focus:border-primary glow-premium-subtle h-12 text-base font-medium"
                />
              </div>
            </div>

            {newProduct.openDate && newProduct.shelfLifeDays && (
              <div className="p-6 bg-primary/5 rounded-xl border border-primary/20">
                <div className="flex items-center gap-3 mb-3">
                  <CalendarDays className="h-5 w-5 text-primary" />
                  <span className="text-lg font-semibold text-primary">Vista Previa del Cronograma:</span>
                </div>
                <div className="text-sm text-muted-foreground leading-relaxed">
                  {(() => {
                    const shelfLife = Number.parseInt(newProduct.shelfLifeDays)
                    if (shelfLife > 0) {
                      const expirationDate = calculateExpirationDate(newProduct.openDate, shelfLife)
                      const [year, month, day] = expirationDate.split("-").map(Number)
                      const expDate = new Date(year, month - 1, day)
                      const actualExpiryDate = new Date(expDate)
                      actualExpiryDate.setDate(expDate.getDate() + 1)

                      const expiryYear = actualExpiryDate.getFullYear()
                      const expiryMonth = String(actualExpiryDate.getMonth() + 1).padStart(2, "0")
                      const expiryDay = String(actualExpiryDate.getDate()).padStart(2, "0")
                      const expiryDateString = `${expiryYear}-${expiryMonth}-${expiryDay}`

                      return `Se abrió: ${formatDate(newProduct.openDate)} → Válido hasta: ${formatDate(expirationDate)} → Caduca: ${formatDate(expiryDateString)}`
                    }
                    return ""
                  })()}
                </div>
              </div>
            )}

            <Button
              onClick={addProduct}
              className="w-full glow-premium bg-gradient-to-r from-primary to-secondary hover:from-primary/90 hover:to-secondary/90 h-14 text-lg font-bold transition-all duration-300 hover:scale-[1.02] shadow-xl"
            >
              <Plus className="h-6 w-6 mr-3" />
              Registrar Producto Premium
            </Button>
          </CardContent>
        </Card>

        <Card className="border-secondary/30 glow-premium-subtle bg-gradient-to-br from-card via-card to-secondary/5 animate-slide-up shadow-xl">
          <CardHeader className="pb-6">
            <CardTitle className="flex items-center gap-4 text-secondary glow-premium-subtle text-2xl">
              <div className="p-3 rounded-xl bg-gradient-to-br from-secondary/10 to-primary/10 border border-secondary/20 glow-premium-subtle">
                <FileText className="h-6 w-6" />
              </div>
              Gestión Premium de Datos
            </CardTitle>
            <CardDescription className="text-lg">
              Exporta reportes elegantes en PDF o gestiona tus datos con funciones avanzadas
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <Button
                onClick={exportToPDF}
                disabled={products.length === 0}
                className="glow-premium bg-gradient-to-r from-secondary to-primary hover:from-secondary/90 hover:to-primary/90 text-white h-14 text-lg font-bold transition-all duration-300 hover:scale-[1.02] shadow-xl"
              >
                <Download className="h-6 w-6 mr-3" />
                Exportar Reporte PDF ({products.length} productos)
              </Button>

              <div>
                <input ref={fileInputRef} type="file" accept=".json" onChange={importData} className="hidden" />
                <Button
                  onClick={triggerFileInput}
                  className="w-full glow-premium-subtle bg-primary/10 hover:bg-primary/20 text-primary border-2 border-primary/30 hover:border-primary/50 h-14 text-lg font-bold transition-all duration-300 hover:scale-[1.02]"
                  variant="outline"
                >
                  <Upload className="h-6 w-6 mr-3" />
                  Importar Datos
                </Button>
              </div>
            </div>

            <div className="mt-6 p-6 bg-gradient-to-r from-muted/30 to-muted/50 rounded-xl border border-border/50">
              <p className="text-sm text-muted-foreground leading-relaxed">
                <strong className="text-primary">Exportar PDF:</strong> Genera un reporte elegante con diseño premium de
                Häagen-Dazs, perfecto para presentaciones o archivos.
                <br />
                <strong className="text-primary">Importar:</strong> Carga productos desde archivos JSON exportados
                previamente. Los duplicados se omiten automáticamente.
              </p>
            </div>
          </CardContent>
        </Card>

        {products.length > 0 && (
          <Card className="border-secondary/30 glow-premium-subtle bg-gradient-to-br from-card via-card to-secondary/5 animate-slide-up shadow-xl">
            <CardContent className="pt-8">
              <div className="space-y-8">
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-secondary h-6 w-6" />
                  <Input
                    placeholder="Buscar productos premium..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-14 border-secondary/30 focus:border-secondary glow-premium-subtle h-14 text-lg font-medium"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <div className="space-y-3">
                    <Label className="text-sm font-bold text-primary">Filtrar por Estado</Label>
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                      <SelectTrigger className="border-secondary/30 glow-premium-subtle h-12">
                        <Filter className="h-5 w-5 mr-2 text-secondary" />
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-secondary/30">
                        <SelectItem value="all">Todos ({counts.total})</SelectItem>
                        <SelectItem value="fresh">Frescos ({counts.fresh})</SelectItem>
                        <SelectItem value="expiring">Por caducar ({counts.expiring})</SelectItem>
                        <SelectItem value="expired">Caducados ({counts.expired})</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-3">
                    <Label className="text-sm font-bold text-primary">Filtrar por Categoría</Label>
                    <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                      <SelectTrigger className="border-secondary/30 glow-premium-subtle h-12">
                        <Package className="h-5 w-5 mr-2 text-secondary" />
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-secondary/30">
                        <SelectItem value="all">Todas las categorías</SelectItem>
                        {categories.map((category) => (
                          <SelectItem key={category.id} value={category.id}>
                            <div className="flex items-center gap-2">
                              <span>{category.icon}</span>
                              <span>{category.name}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-3">
                    <Label className="text-sm font-bold text-primary">Ordenar por</Label>
                    <Select value={sortBy} onValueChange={setSortBy}>
                      <SelectTrigger className="border-secondary/30 glow-premium-subtle h-12">
                        <ArrowUpDown className="h-5 w-5 mr-2 text-secondary" />
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-secondary/30">
                        <SelectItem value="expiration">Fecha de caducidad</SelectItem>
                        <SelectItem value="daysRemaining">Días restantes</SelectItem>
                        <SelectItem value="name">Nombre</SelectItem>
                        <SelectItem value="openDate">Fecha de apertura</SelectItem>
                        <SelectItem value="category">Categoría</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ... existing products display code with category improvements ... */}

        <div className="space-y-8">
          <div className="flex items-center justify-between">
            <h2 className="text-4xl font-bold text-primary glow-premium-subtle">Productos Premium</h2>
            {products.length > 0 && (
              <Badge
                variant="secondary"
                className="glow-premium-subtle bg-gradient-to-r from-secondary/20 to-primary/20 text-secondary-foreground px-6 py-3 text-lg font-bold border border-secondary/30"
              >
                {filteredAndSortedProducts.length} de {products.length} productos
              </Badge>
            )}
          </div>

          {/* ... existing products grid with enhanced category display ... */}

          {products.length === 0 ? (
            <Card className="animate-fade-in shadow-xl">
              <CardContent className="text-center py-16">
                <div className="relative">
                  <Package className="h-20 w-20 text-muted-foreground mx-auto mb-6 opacity-50" />
                  <Sparkles className="h-6 w-6 text-secondary absolute top-0 right-1/2 transform translate-x-8 animate-pulse" />
                </div>
                <p className="text-muted-foreground text-2xl font-bold mb-2">No tienes productos registrados</p>
                <p className="text-lg text-muted-foreground">
                  Comienza agregando tu primer producto premium usando el formulario superior
                </p>
              </CardContent>
            </Card>
          ) : filteredAndSortedProducts.length === 0 ? (
            <Card className="animate-fade-in shadow-xl">
              <CardContent className="text-center py-16">
                <Search className="h-20 w-20 text-muted-foreground mx-auto mb-6 opacity-50" />
                <p className="text-muted-foreground text-2xl font-bold mb-2">No se encontraron productos</p>
                <p className="text-lg text-muted-foreground">Intenta ajustar los filtros o el término de búsqueda</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
              {filteredAndSortedProducts.map((product) => {
                const validDaysRemaining = getValidDaysRemaining(product)
                const isEditing = editingProduct?.id === product.id
                const progressValue = getProgressValue(product)
                const categoryInfo = getCategoryInfo(product.category || "otros")

                return (
                  <Card
                    key={product.id}
                    className={`relative transition-all duration-300 hover:shadow-2xl ${getCardBorderStyle(validDaysRemaining)} hover:scale-[1.03]`}
                  >
                    <CardHeader className="pb-6">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          {isEditing ? (
                            <Input
                              value={editingProduct.name}
                              onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                              className="text-xl font-bold border-primary/30 glow-premium-subtle mb-3"
                            />
                          ) : (
                            <CardTitle className="text-xl text-card-foreground font-bold mb-3">
                              {product.name}
                            </CardTitle>
                          )}

                          <div className="flex items-center gap-2 mb-4">
                            <div className={`w-3 h-3 rounded-full ${categoryInfo.color}`} />
                            <span className="text-sm font-medium text-muted-foreground">
                              {categoryInfo.icon} {categoryInfo.name}
                            </span>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          {isEditing ? (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={saveEditProduct}
                                className="text-green-600 hover:text-green-700 hover:bg-green-50 font-semibold"
                              >
                                Guardar
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={cancelEdit}
                                className="text-gray-600 hover:text-gray-700 hover:bg-gray-50 font-semibold"
                              >
                                Cancelar
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => startEditProduct(product)}
                                className="text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all duration-200"
                              >
                                <Edit className="h-5 w-5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => removeProduct(product.id)}
                                className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all duration-200"
                              >
                                <Trash2 className="h-5 w-5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <Badge
                          className={`${getStatusColor(validDaysRemaining)} flex items-center gap-2 px-4 py-2 font-bold text-sm`}
                        >
                          {getStatusIcon(validDaysRemaining)}
                          {getStatusText(validDaysRemaining)}
                        </Badge>
                      </div>

                      <div className="space-y-4">
                        <div className="flex justify-between text-sm text-muted-foreground font-semibold">
                          <span>Nivel de Frescura</span>
                          <span className="text-primary font-bold">{Math.round(100 - progressValue)}%</span>
                        </div>
                        <div className="relative">
                          <Progress value={progressValue} className="h-4" />
                          <div
                            className={`absolute top-0 left-0 h-4 rounded-full transition-all duration-500 ${getProgressColor(validDaysRemaining)} shadow-lg`}
                            style={{ width: `${progressValue}%` }}
                          />
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-6">
                      <div className="p-4 bg-muted/30 rounded-xl border border-border/50">
                        <div className="flex items-center gap-3 mb-3">
                          <CalendarDays className="h-5 w-5 text-primary" />
                          <span className="text-sm font-semibold text-primary">Cronograma del Producto:</span>
                        </div>
                        <div className="text-xs text-muted-foreground leading-relaxed">
                          {getProductTimeline(product)}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4">
                        <div className="flex items-center gap-4 text-sm">
                          <Calendar className="h-6 w-6 text-secondary flex-shrink-0" />
                          <div className="flex-1">
                            {isEditing ? (
                              <div className="flex items-center gap-3">
                                <Input
                                  type="date"
                                  value={editingProduct.openDate}
                                  onChange={(e) => setEditingProduct({ ...editingProduct, openDate: e.target.value })}
                                  className="h-10 text-sm border-primary/30 glow-premium-subtle"
                                />
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setEditingProduct({ ...editingProduct, openDate: getTodayDate() })}
                                  className="text-xs text-primary hover:text-primary/80 font-semibold"
                                >
                                  Hoy
                                </Button>
                              </div>
                            ) : (
                              <div>
                                <span className="font-semibold text-foreground">Se Abrió:</span>
                                <span className="ml-3 text-muted-foreground">
                                  {formatDateWithDay(product.openDate)}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-4 text-sm">
                          <Clock className="h-6 w-6 text-primary flex-shrink-0" />
                          <div className="flex-1">
                            <span className="font-semibold text-foreground">Válido Hasta:</span>
                            <span className="ml-3 text-muted-foreground">
                              {formatDateWithDay(product.expirationDate)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 text-sm">
                          <Timer className="h-6 w-6 text-secondary flex-shrink-0" />
                          <div className="flex-1">
                            <span className="font-semibold text-foreground">Estado:</span>
                            <span
                              className={`ml-3 font-bold ${
                                validDaysRemaining <= 0
                                  ? "text-red-600"
                                  : validDaysRemaining <= 1
                                    ? "text-orange-600"
                                    : validDaysRemaining <= 2
                                      ? "text-yellow-600"
                                      : "text-green-700"
                              }`}
                            >
                              {getStatusText(validDaysRemaining)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-4 border-t border-border/50">
                        <div className="flex items-center justify-between text-sm">
                          {isEditing ? (
                            <div className="flex items-center gap-3">
                              <span className="text-muted-foreground font-medium">Vida Útil:</span>
                              <Input
                                type="number"
                                min="1"
                                value={editingProduct.shelfLifeDays}
                                onChange={(e) =>
                                  setEditingProduct({
                                    ...editingProduct,
                                    shelfLifeDays: Number.parseInt(e.target.value) || 1,
                                  })
                                }
                                className="h-10 w-24 text-sm border-primary/30 glow-premium-subtle"
                              />
                              <span className="text-muted-foreground font-medium">días</span>
                            </div>
                          ) : (
                            <>
                              <span className="text-muted-foreground font-medium">Vida Útil Total:</span>
                              <span className="font-bold text-foreground">{product.shelfLifeDays} días</span>
                            </>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
