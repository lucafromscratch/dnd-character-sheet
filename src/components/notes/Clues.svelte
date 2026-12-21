<script>
  import { v4 as uuid } from 'uuid'
  import { t } from '../../i18n/index.js'
  import { askConfirm } from '../../stores/dialog.js'
  import Icon from './JournalIcon.svelte'

  export let source = null
  export let items = []
  export let update
  export let go
  let draft = ''
  let filter = 'openClues'
  let editing = ''
  let text = ''
  $: clues = source ? source.item.clues.map(clue => ({ ...clue, source })) : items.filter(c =>
    filter === 'all' || (filter === 'solvedClues') === c.done)

  function add() {
    if (!draft.trim()) return
    update(source, { clues: [...source.item.clues, { id: uuid(), text: draft.trim(), done: false }] })
    draft = ''
  }
  function change(clue, fields) {
    update(clue.source, { clues: clue.source.item.clues.map(c => c.id === clue.id ? { ...c, ...fields } : c) })
    editing = ''
  }
  async function remove(clue) {
    if (await askConfirm($t('notes.deleteClue'))) {
      update(clue.source, { clues: clue.source.item.clues.filter(c => c.id !== clue.id) })
    }
  }
</script>

<div class:board={!source}>
  {#if source}
    <form on:submit|preventDefault={add}>
      <input aria-label={$t('notes.newClue')} placeholder={$t('notes.clueText')} bind:value={draft} />
      <button class="action" disabled={!draft.trim()} aria-label={$t('notes.newClue')}><Icon name="add" /></button>
    </form>
  {:else}
    <div class="filters">
      {#each ['openClues', 'solvedClues', 'all'] as key}
        <button class="pick" class:selected={filter === key} aria-pressed={filter === key} on:click={() => filter = key}>{$t('notes.' + key)}</button>
      {/each}
    </div>
    {#if !clues.length}
      <p>{items.length ? $t('notes.emptyClues') : $t('notes.clueHint')}</p>
    {/if}
  {/if}
  {#each clues as clue (clue.id)}
    <div class="clue">
      {#if editing === clue.id}
        <form on:submit|preventDefault={() => text.trim() && change(clue, { text: text.trim() })}>
          <input aria-label={$t('common.edit')} bind:value={text} />
          <button class="action" disabled={!text.trim()} aria-label={$t('notes.save')}><Icon name="check" /></button>
          <button class="action" type="button" aria-label={$t('common.cancel')} on:click={() => editing = ''}><Icon name="close" /></button>
        </form>
      {:else}
        <div class="line">
          <label class:solved={clue.done}>
            <input type="checkbox" checked={clue.done} title={$t(clue.done ? 'notes.reopen' : 'notes.resolve')}
              on:change={() => change(clue, { done: !clue.done })} />
            <span>{clue.text}</span>
          </label>
          <button class="action" aria-label={$t('common.edit') + ' ' + clue.text} on:click={() => { editing = clue.id; text = clue.text }}><Icon name="edit" size={15} /></button>
          <button class="action" aria-label={$t('common.delete') + ' ' + clue.text} on:click={() => remove(clue)}><Icon name="close" size={16} /></button>
        </div>
      {/if}
      {#if !source}
        <button class="origin" on:click={() => go(clue.source)}>
          <Icon name="entries" size={16} />{clue.source.meta} · {clue.source.label}<Icon name="next" size={16} />
        </button>
      {/if}
    </div>
  {/each}
</div>

<style>
  .board { max-width: 820px; margin: auto; padding: 18px; font-size: 16px; }
  .filters, form, .line, label, .origin { display: flex; align-items: center; gap: 6px; }
  .filters { flex-wrap: wrap; margin-bottom: 12px; }
  .filters button { padding: 9px 14px; font-size: 14px; }
  .clue { padding-block: 4px; font: 14px/1.5 var(--font-body); }
  .board .clue { border-top: 1px solid var(--border); padding-block: 10px; font-size: 16px; }
  form { gap: 2px; margin-bottom: 6px; }
  .line { gap: 0; }
  label, form input { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  label { cursor: pointer; align-items: flex-start; gap: 9px; }
  input[type="checkbox"] { margin: 0; width: 16px; height: 16px; min-height: 16px; flex: none; cursor: pointer; position: relative; top: 3px; }
  form input { border: 1px solid var(--border); background: var(--surface); }
  .solved, p { color: var(--text-muted); }
  .solved { text-decoration: line-through; }
  .action, .origin { border: 0; background: transparent; cursor: pointer; color: var(--text-muted); padding: 0; }
  .action { width: 30px; min-height: 36px; display: grid; place-items: center; }
  .action:hover, .origin { color: var(--ink); }
  .action:disabled { opacity: .5; cursor: default; }
  .origin { text-align: left; min-height: 32px; margin-left: 25px; font: 500 13px var(--font-body); overflow-wrap: anywhere; }
  .origin:hover { text-decoration: underline; }
  @media (pointer: coarse) { .action { width: 42px; } }
</style>
