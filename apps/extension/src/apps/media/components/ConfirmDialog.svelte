<script lang="ts">
  let {
    title,
    message,
    cancelLabel,
    confirmLabel,
    onsettle,
  }: {
    title: string
    message: string
    cancelLabel: string
    confirmLabel: string
    onsettle: (confirmed: boolean) => void
  } = $props()

  const ids = $props.id()

  const focus = (button: HTMLButtonElement) => button.focus()

  const cancelOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return
    event.preventDefault()
    onsettle(false)
  }
</script>

<svelte:window onkeydown={cancelOnEscape} />

<div class="scrim">
  <div
    class="dialog"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="{ids}-title"
    aria-describedby="{ids}-message"
  >
    <h2 id="{ids}-title" class="title">{title}</h2>
    <p id="{ids}-message" class="message">{message}</p>
    <div class="actions">
      <button class="cancel" type="button" onclick={() => onsettle(false)} {@attach focus}>
        {cancelLabel}
      </button>
      <button class="confirm" type="button" onclick={() => onsettle(true)}>{confirmLabel}</button>
    </div>
  </div>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgb(0 0 0 / 0.24);
    animation: fade-in 140ms ease-out;
  }

  .dialog {
    width: 100%;
    max-width: 340px;
    padding: 20px 18px 16px;
    border: 0.5px solid var(--glass-border);
    border-radius: 14px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    color: var(--glass-text);
    -webkit-backdrop-filter: blur(28px) saturate(1.6);
    backdrop-filter: blur(28px) saturate(1.6);
    animation: dialog-in 160ms ease-out;
  }

  .title {
    margin: 0 0 6px;
    font-size: 14px;
    font-weight: 700;
  }

  .message {
    margin: 0 0 18px;
    color: var(--glass-muted);
    font-size: 12.5px;
    font-weight: 400;
    line-height: 1.55;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .actions button {
    height: 28px;
    padding: 0 14px;
    border: none;
    border-radius: 8px;
    font-size: 12.5px;
    font-weight: 600;
  }

  .cancel {
    background: var(--glass-hover);
  }

  .cancel:hover {
    background: color-mix(in srgb, var(--glass-hover), var(--glass-text) 8%);
  }

  .confirm {
    background: #d93a30;
    color: #fff;
  }

  .confirm:hover {
    background: #c4322a;
  }

  @keyframes fade-in {
    from {
      opacity: 0;
    }
  }

  @keyframes dialog-in {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .scrim,
    .dialog {
      animation: none;
    }
  }
</style>
