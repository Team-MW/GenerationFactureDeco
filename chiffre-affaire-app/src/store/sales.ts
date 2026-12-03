import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { dayKey } from '@/lib/day'
import { sessionToken } from '@/lib/session'

// Les saisies sont lues et enregistrées par le logiciel de gestion (table deco_ca), plus par une base séparée.
const API = '/api/chiffre-affaire'
async function call<T>(url: string, init?: RequestInit): Promise<{ data: T | null; error: string | null }> {
  try {
    // Chaque appel porte un jeton de session à jour : la session ne peut plus expirer pendant une saisie.
    const send = async (fresh = false) => {
      const token = await sessionToken(fresh)
      return fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } })
    }
    let response = await send()
    // Refus malgré tout : on redemande un jeton tout neuf et on réessaie une fois, pour ne pas perdre la saisie.
    if (response.status === 401) response = await send(true)
    // Vraiment déconnecté : retour à la page de connexion du logiciel.
    if (response.status === 401) {
      window.location.href = '/connexion?retour=' + encodeURIComponent(window.location.pathname)
      return { data: null, error: 'Session expirée' }
    }
    const body = await response.json().catch(() => null)
    if (!response.ok) return { data: null, error: body?.error ?? `HTTP ${response.status}` }
    return { data: body as T, error: null }
  } catch (error) {
    return { data: null, error: error instanceof Error ? error.message : 'Réseau indisponible' }
  }
}

export interface Sale {
  id: string
  date: string
  clientName?: string
  description?: string
  amount: number
  paymentMethod: 'CB' | 'ESPECE' | 'FLOA' | 'VIREMENT' | 'CA'
  orderNumber?: string
}

export const useSalesStore = defineStore('sales', () => {
  const sales = ref<Sale[]>([])
  const isLoading = ref(false)

  const fetchSales = async () => {
    isLoading.value = true
    const { data, error } = await call<Sale[]>(API)
      
    if (!error && data) {
      sales.value = data
    } else {
      console.error('Error fetching sales:', error)
    }
    isLoading.value = false
  }

  const addSale = async (sale: Omit<Sale, 'id'>) => {
    const payload = {
      ...sale,
      clientName: sale.clientName || 'Client',
      description: sale.description || (sale.paymentMethod === 'CA' ? 'Chiffre d\'Affaires' : 'Vente')
    }

    const { data, error } = await call<Sale>(API, { method: 'POST', body: JSON.stringify(payload) })
      
    if (!error && data) {
      // Une saisie datée d'hier se range à sa place dans la liste (la plus récente en premier), pas tout en haut.
      sales.value = [data, ...sales.value].sort((a, b) => b.date.slice(0, 10).localeCompare(a.date.slice(0, 10)))
      return true
    }
    console.error('Error adding sale:', error)
    return false
  }

  const deleteSale = async (id: string) => {
    const { error } = await call(`${API}?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      
    if (!error) {
      sales.value = sales.value.filter(s => s.id !== id)
    } else {
      console.error('Error deleting sale:', error)
    }
  }

  const deleteAllSales = async () => {
    if (!confirm('Voulez-vous vraiment TOUT effacer ?')) return
    
    isLoading.value = true
    const { error } = await call(`${API}?tout=1`, { method: 'DELETE' })
      
    if (!error) {
      sales.value = []
    } else {
      console.error('Error deleting all sales:', error)
    }
    isLoading.value = false
  }

  const caSales = computed(() => sales.value.filter(s => s.paymentMethod === 'CA'))
  const encaissementSales = computed(() => sales.value.filter(s => s.paymentMethod !== 'CA'))

  // === CA ===
  const todayCA = computed(() => {
    const today = new Date().toLocaleDateString('fr-FR')
    return caSales.value
      .filter(sale => new Date(sale.date).toLocaleDateString('fr-FR') === today)
      .reduce((sum, sale) => sum + sale.amount, 0)
  })

  const thisWeekCA = computed(() => {
    const now = new Date()
    const startOfWeek = new Date(now)
    const day = startOfWeek.getDay()
    const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1)
    startOfWeek.setDate(diff)
    startOfWeek.setHours(0, 0, 0, 0)

    return caSales.value
      .filter(sale => new Date(sale.date) >= startOfWeek)
      .reduce((sum, sale) => sum + sale.amount, 0)
  })

  const thisMonthCA = computed(() => {
    const now = new Date()
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

    return caSales.value
      .filter(sale => new Date(sale.date) >= startOfMonth)
      .reduce((sum, sale) => sum + sale.amount, 0)
  })

  // === Encaissements (Aujourd'hui) ===
  const todayRevenueCB = computed(() => {
    const today = new Date().toLocaleDateString('fr-FR')
    return encaissementSales.value
      .filter(sale => new Date(sale.date).toLocaleDateString('fr-FR') === today && sale.paymentMethod === 'CB')
      .reduce((sum, sale) => sum + sale.amount, 0)
  })

  const todayRevenueEspece = computed(() => {
    const today = new Date().toLocaleDateString('fr-FR')
    return encaissementSales.value
      .filter(sale => new Date(sale.date).toLocaleDateString('fr-FR') === today && sale.paymentMethod === 'ESPECE')
      .reduce((sum, sale) => sum + sale.amount, 0)
  })

  const todayRevenueFloa = computed(() => {
    const today = new Date().toLocaleDateString('fr-FR')
    return encaissementSales.value
      .filter(sale => new Date(sale.date).toLocaleDateString('fr-FR') === today && sale.paymentMethod === 'FLOA')
      .reduce((sum, sale) => sum + sale.amount, 0)
  })

  const todayRevenueVirement = computed(() => {
    const today = new Date().toLocaleDateString('fr-FR')
    return encaissementSales.value
      .filter(sale => new Date(sale.date).toLocaleDateString('fr-FR') === today && sale.paymentMethod === 'VIREMENT')
      .reduce((sum, sale) => sum + sale.amount, 0)
  })

  const todayEncaissementTotal = computed(() => {
    const today = new Date().toLocaleDateString('fr-FR')
    return encaissementSales.value
      .filter(sale => new Date(sale.date).toLocaleDateString('fr-FR') === today)
      .reduce((sum, sale) => sum + sale.amount, 0)
  })

  const thisWeekEncaissementTotal = computed(() => {
    const now = new Date()
    const startOfWeek = new Date(now)
    const day = startOfWeek.getDay()
    const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1)
    startOfWeek.setDate(diff)
    startOfWeek.setHours(0, 0, 0, 0)

    return encaissementSales.value
      .filter(sale => new Date(sale.date) >= startOfWeek)
      .reduce((sum, sale) => sum + sale.amount, 0)
  })

  const thisMonthEncaissementTotal = computed(() => {
    const now = new Date()
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

    return encaissementSales.value
      .filter(sale => new Date(sale.date) >= startOfMonth)
      .reduce((sum, sale) => sum + sale.amount, 0)
  })

  // === Hier (pour rattraper un oubli de la veille) ===
  const onDay = (list: Sale[], key: string) => list.filter(sale => sale.date.slice(0, 10) === key).reduce((sum, sale) => sum + sale.amount, 0)
  const yesterdayCA = computed(() => onDay(caSales.value, dayKey(-1)))
  const yesterdayEncaissementTotal = computed(() => onDay(encaissementSales.value, dayKey(-1)))

  // === Anciens getters pour ne pas casser AddSale/Dashboard s'ils les utilisent (on va les nettoyer ou les adapter) ===
  const totalRevenue = computed(() => sales.value.reduce((sum, sale) => sum + sale.amount, 0))
  const todayRevenue = computed(() => todayEncaissementTotal.value)
  const thisWeekRevenue = computed(() => thisWeekCA.value)
  const thisMonthRevenue = computed(() => thisMonthCA.value)

  return {
    sales,
    caSales,
    encaissementSales,
    isLoading,
    fetchSales,
    addSale,
    deleteSale,
    deleteAllSales,
    todayCA,
    thisWeekCA,
    thisMonthCA,
    todayRevenueCB,
    todayRevenueEspece,
    todayRevenueFloa,
    todayRevenueVirement,
    todayEncaissementTotal,
    thisWeekEncaissementTotal,
    thisMonthEncaissementTotal,
    yesterdayCA,
    yesterdayEncaissementTotal,
    // Keep for compatibility during transition
    totalRevenue,
    todayRevenue,
    thisWeekRevenue,
    thisMonthRevenue
  }
})

