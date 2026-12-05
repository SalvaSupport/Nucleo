import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ClipboardList, Send } from 'lucide-react'
import { supabase } from '../lib/supabase'

const areas = ['Ciudad de México', 'Querétaro', 'Monterrey–Saltillo'] as const
type Area = typeof areas[number]
const sharedPilot = import.meta.env.PROD || import.meta.env.VITE_ATEC_LOCAL_PILOT === 'true'
type Visit = { technicianName?: string; ticket: string; branch: string; area: Area; reason: string; createdAt: string }
type VisitForm = { ticket: string; branch: string; area: Area | ''; reason: string }

const emptyForm: VisitForm = { ticket: '', branch: '', area: '', reason: '' }
const dateFormat = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })

function readVisits(key: string): Visit[] {
  const stored = localStorage.getItem(key)
  return stored ? JSON.parse(stored) : []
}

export default function AtecAdmin({ userId }: { userId: string }) {
  const storageKey = `nucleo-atec-admin-v1:${userId}`
  const [saving, setSaving] = useState(false)
  const [visits, setVisits] = useState<Visit[]>([])
  const [branches, setBranches] = useState<{ id: string; name: string; code: string }[]>([])
  const [form, setForm] = useState(emptyForm)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [areaFilter, setAreaFilter] = useState<Area | ''>('')
  const visibleVisits = areaFilter ? visits.filter(visit => visit.area === areaFilter) : visits

  useEffect(() => {
    if (sharedPilot) {
      let active = true
      async function refresh() {
        const { data, error } = await supabase.from('atec_visits')
          .select('ticket,branch,area,reason,created_at,technician_name').order('created_at', { ascending: false })
        if (!active) return
        if (error) setError('No se pudieron consultar las visitas de ATEC.')
        else setVisits(data.map(row => ({
          ticket: row.ticket, branch: row.branch, area: row.area, reason: row.reason,
          createdAt: row.created_at, technicianName: row.technician_name,
        })))
      }
      void refresh()
      const timer = window.setInterval(refresh, 4000)
      return () => { active = false; window.clearInterval(timer) }
    }
    try {
      setVisits(readVisits(storageKey))
    } catch {
      setError('No se pudieron leer las visitas guardadas en este navegador.')
    }
  }, [storageKey])

  useEffect(() => {
    let active = true
    async function loadBranches() {
      const { data } = await supabase.from('locations').select('id,name,code')
        .eq('location_type', 'BRANCH').eq('is_active', true).order('name')
      if (active && data) setBranches(data)
    }
    void loadBranches()
    return () => { active = false }
  }, [])

  async function createVisit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    const ticket = form.ticket.trim().toUpperCase()
    const branch = form.branch.trim()
    const reason = form.reason.trim()
    if (!ticket || !branch || !form.area || !reason) {
      setError('Completa el ticket, la sucursal, el área y el motivo.')
      return
    }

    try {
      if (sharedPilot) {
        if (saving) return
        const area = form.area
        setSaving(true)
        try {
          const { data, error } = await supabase.from('atec_visits')
            .insert({ ticket, branch, area, reason }).select('created_at').single()
          if (error) {
            setError(error.code === '23505' ? 'El ticket ' + ticket + ' ya tiene una visita registrada.'
              : 'No se pudo enviar la visita. Tu captura sigue en el formulario.')
            return
          }
          setVisits(current => [{ ticket, branch, reason, area, createdAt: data.created_at },
            ...current.filter(visit => visit.ticket !== ticket)])
          setAreaFilter('')
          setForm(emptyForm)
          setMessage('Visita ' + ticket + ' enviada a ' + area + '.')
        } finally {
          setSaving(false)
        }
        return
      }
      const saved = readVisits(storageKey)
      if (saved.some(visit => visit.ticket === ticket)) {
        setError(`El ticket ${ticket} ya tiene una visita registrada.`)
        return
      }
      const visit: Visit = { ticket, branch, reason, area: form.area, createdAt: new Date().toISOString() }
      const updated = [visit, ...saved]
      localStorage.setItem(storageKey, JSON.stringify(updated))
      setVisits(updated)
      setAreaFilter('')
      setForm(emptyForm)
      setMessage(`Visita ${ticket} guardada para ${visit.area} en la demostración.`)
    } catch {
      setError('No se pudo guardar la visita. Tu captura sigue en el formulario.')
    }
  }

  return (
    <>
      <header className="mb-6 flex items-center gap-3">
        <ClipboardList size={28} className="text-nucleo-orange" aria-hidden="true" />
        <h2 className="text-3xl font-black">ATEC Admin</h2>
      </header>
      <p className="mb-5 rounded-xl border border-mac-border px-4 py-3 text-sm text-mac-muted">
        {sharedPilot ? 'Visitas compartidas con la bandeja de técnicos.' : 'Modo de prueba. Las visitas se guardan en este navegador.'}
      </p>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section className="mac-card p-4 sm:p-5" aria-labelledby="atec-new-visit">
          <h3 id="atec-new-visit" className="mb-4 text-xl font-bold">Nueva visita</h3>
          <form className="space-y-4" onSubmit={createVisit}>
            <label className="block text-sm font-semibold">
              ID del ticket
              <input className="mac-input mt-1 w-full" required maxLength={80} value={form.ticket}
                onChange={event => setForm({ ...form, ticket: event.target.value })} />
            </label>
            <label className="block text-sm font-semibold">
              Sucursal
              <input className="mac-input mt-1 w-full" required maxLength={160} list="atec-branches" value={form.branch}
                onChange={event => setForm({ ...form, branch: event.target.value })} />
              <datalist id="atec-branches">
                {branches.map(branch => <option key={branch.id} value={`${branch.code} · ${branch.name}`} />)}
              </datalist>
            </label>
            <label className="block text-sm font-semibold">
              Área
              <select className="mac-input mt-1 w-full" required value={form.area}
                onChange={event => setForm({ ...form, area: event.target.value as VisitForm['area'] })}>
                <option value="" disabled>Selecciona un área</option>
                {areas.map(area => <option key={area}>{area}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Motivo de la visita
              <textarea className="mac-input mt-1 w-full" required rows={4} maxLength={2000} value={form.reason}
                onChange={event => setForm({ ...form, reason: event.target.value })} />
            </label>
            {error && <p className="text-sm text-red-500" role="alert">{error}</p>}
            {message && <p className="text-sm text-mac-ink" role="status">{message}</p>}
            <button type="submit" disabled={saving} className="mac-button flex items-center justify-center gap-2">
              <Send size={17} aria-hidden="true" /> Enviar al área
            </button>
          </form>
        </section>
        <section className="mac-card p-4 sm:p-5" aria-labelledby="atec-visits">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 id="atec-visits" className="text-xl font-bold">Visitas registradas</h3>
            <select className="mac-input w-auto max-w-full" aria-label="Filtrar visitas por área" value={areaFilter}
              onChange={event => setAreaFilter(event.target.value as Area | '')}>
              <option value="">Todas las áreas</option>
              {areas.map(area => <option key={area}>{area}</option>)}
            </select>
          </div>
          {visibleVisits.length ? (
            <ul className="divide-y divide-mac-border">
              {visibleVisits.map(visit => (
                <li key={visit.ticket} className="break-words py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>{visit.ticket} · {visit.branch}</strong>
                    <span className="rounded-full border border-mac-border px-2 py-0.5 text-xs">{visit.technicianName ?? "Libre"}</span>
                  </div>
                  <p className="mt-1 text-sm text-mac-muted">
                    {visit.area} · <time dateTime={visit.createdAt}>{dateFormat.format(new Date(visit.createdAt))}</time>
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-sm">{visit.reason}</p>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-mac-muted">Todavía no hay visitas registradas en esta vista.</p>}
        </section>
      </div>
    </>
  )
}

