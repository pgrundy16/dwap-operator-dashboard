// After a confirmed action the control that opened the confirmation is usually disabled while saving, which drops
// focus to the page body. When the action settles, put focus back on that control, or on the open tab.
let opener = null;

export function rememberOpener(element) {
  opener = element instanceof HTMLElement ? element : null;
}

export function restoreFocusAfterAction(root = document) {
  const active = root.activeElement;
  if (active && active !== root.body) return false;
  const target = opener && opener.isConnected && !opener.disabled && opener.getClientRects().length
    ? opener
    : root.querySelector('.detail-panel [role="tab"][aria-selected="true"]');
  target?.focus?.();
  return Boolean(target);
}
