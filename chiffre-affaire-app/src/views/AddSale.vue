<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSalesStore, type Sale } from '@/store/sales'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { dayKey } from '@/lib/day'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Loader2, ArrowLeft, CheckCircle2 } from 'lucide-vue-next'

const router = useRouter()
const store = useSalesStore()

const formData = ref({
  date: dayKey(0),
  amount: '',
  paymentMethod: 'CB' as Sale['paymentMethod']
})

const isSubmitting = ref(false)
const isSuccess = ref(false)
const failure = ref('')

const handleSubmit = async () => {
  if (!formData.value.amount || !formData.value.date || formData.value.date > dayKey(0)) return

  isSubmitting.value = true
  failure.value = ''
  
  const saved = await store.addSale({
    date: formData.value.date,
    amount: parseFloat(formData.value.amount),
    paymentMethod: formData.value.paymentMethod
  })
  
  isSubmitting.value = false
  // Rien n'est annoncé comme enregistré tant que le serveur ne l'a pas confirmé.
  if (!saved) {
    failure.value = "La saisie n'a pas été enregistrée. Vérifiez la connexion puis réessayez."
    return
  }
  isSuccess.value = true
  
  setTimeout(() => {
    router.push({ name: 'home' })
  }, 800)
}
</script>

<template>
  <div class="max-w-xl mx-auto w-full pb-10">
    <button 
      @click="router.push({ name: 'home' })" 
      class="flex items-center text-sm font-medium text-slate-500 hover:text-slate-900 mb-6 transition-colors"
    >
      <ArrowLeft class="w-4 h-4 mr-1" />
      Retour au tableau de bord
    </button>

    <Card class="border-slate-200/60 shadow-md overflow-hidden relative">
      <!-- Success Overlay -->
      <div 
        v-if="isSuccess" 
        class="absolute inset-0 bg-white/95 z-50 flex flex-col items-center justify-center animate-in fade-in zoom-in-95 duration-300 backdrop-blur-sm"
      >
        <div class="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mb-4">
          <CheckCircle2 class="w-8 h-8 text-emerald-600" />
        </div>
        <h3 class="text-xl font-bold text-slate-900">Vente ajoutée !</h3>
        <p class="text-slate-500 mt-2 text-sm">Redirection en cours...</p>
      </div>

      <CardHeader class="border-b border-slate-100 bg-slate-50/50 pb-6">
        <CardTitle class="text-2xl">Nouvelle Vente</CardTitle>
        <CardDescription>Saisissez les informations de la transaction.</CardDescription>
      </CardHeader>
      
      <form @submit.prevent="handleSubmit">
        <CardContent class="space-y-5 pt-6">
          <div class="space-y-2.5">
            <Label for="date" class="text-slate-600">Date de la vente</Label>
            <Input 
              id="date" 
              type="date" 
              v-model="formData.date" 
              :max="dayKey(0)"
              class="h-11 shadow-sm focus-visible:ring-slate-900 transition-all"
              required 
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="space-y-2.5">
              <Label class="text-slate-600">Moyen de paiement</Label>
              <Select v-model="formData.paymentMethod">
                <SelectTrigger class="h-12 text-base font-medium shadow-sm focus:ring-slate-900">
                  <SelectValue placeholder="Sélectionnez..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="CB">Carte Bancaire (CB)</SelectItem>
                    <SelectItem value="ESPECE">Espèce</SelectItem>
                    <SelectItem value="FLOA">Floa</SelectItem>
                    <SelectItem value="VIREMENT">Virement</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            
            <div class="space-y-2.5">
              <Label for="amount" class="text-slate-600">Montant (€)</Label>
              <div class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-medium">€</span>
                <Input 
                  id="amount" 
                  type="number" 
                  inputmode="decimal"
                  step="0.01" 
                  min="0" 
                  v-model="formData.amount" 
                  placeholder="0.00" 
                  class="pl-8 h-12 text-lg font-semibold shadow-sm focus-visible:ring-slate-900 transition-all"
                  required 
                />
              </div>
            </div>
          </div>
          <p v-if="failure" role="alert" class="text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{{ failure }}</p>
        </CardContent>
        
        <CardFooter class="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-4 pb-6 bg-slate-50/30 border-t border-slate-50">
          <Button 
            variant="ghost" 
            type="button" 
            class="w-full sm:w-auto text-slate-500 hover:text-slate-900"
            @click="router.push({ name: 'home' })"
            :disabled="isSubmitting"
          >
            Annuler
          </Button>
          <Button 
            type="submit" 
            class="w-full sm:w-auto h-11 px-8 bg-slate-900 hover:bg-slate-800 text-white shadow-md hover:shadow-lg transition-all"
            :disabled="isSubmitting"
          >
            <Loader2 v-if="isSubmitting" class="w-4 h-4 mr-2 animate-spin" />
            <span v-if="isSubmitting">Enregistrement...</span>
            <span v-else>Valider la vente</span>
          </Button>
        </CardFooter>
      </form>
    </Card>
  </div>
</template>
