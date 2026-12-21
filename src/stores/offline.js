import { writable } from 'svelte/store'

export const offlineStatus = writable(null)

function observe(registration) {
  function refresh() {
    if (registration.waiting && registration.active) offlineStatus.set('update')
    else if (registration.active?.state === 'activated') offlineStatus.set('ready')
    else if (registration.installing || registration.waiting || registration.active) offlineStatus.set('preparing')
    else offlineStatus.set('failed')
  }

  function watch(worker) {
    worker?.addEventListener('statechange', refresh)
    refresh()
  }

  registration.onupdatefound = () => watch(registration.installing)
  watch(registration.installing || registration.waiting || registration.active)
}

export async function enableOffline() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    offlineStatus.set('unsupported')
    return
  }
  offlineStatus.set('preparing')
  try {
    const registration = await navigator.serviceWorker.register('./sw.js', {
      scope: './', updateViaCache: 'none',
    })
    observe(registration)
  } catch (error) {
    console.warn('Offline registration failed.', error)
    offlineStatus.set('failed')
  }
}
