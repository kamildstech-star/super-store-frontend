export const arrowKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

const controls = 'button, input:not([type="hidden"]), select, textarea, a[href], [tabindex]';

export function focusableControls(scope, selector = controls) {
  return [...(scope?.querySelectorAll(selector) ?? [])].filter(control =>
    control.tabIndex >= 0 &&
    !control.matches(':disabled, [aria-disabled="true"]') &&
    !control.closest('[hidden], [inert], [aria-hidden="true"]') &&
    control.getClientRects().length &&
    getComputedStyle(control).visibility === 'visible'
  );
}

export function keepsNativeArrows(target, key) {
  if (!target?.matches) return false;
  if (target.matches('select, textarea, [role="combobox"], input[type="number"], input[type="radio"], input[type="range"], input[type="date"], input[type="time"], input[type="datetime-local"]')) return true;
  return (key === 'ArrowLeft' || key === 'ArrowRight') &&
    target.matches('input:not([type="checkbox"]):not([type="file"]):not([type="button"]):not([type="submit"]):not([type="reset"])');
}

export function directionalTarget(target, items, key, { alignedOnly = false } = {}) {
  const vertical = key === 'ArrowUp' || key === 'ArrowDown';
  const sign = key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 1;
  const origin = target.getBoundingClientRect();
  const center = rect => [rect.left + rect.width / 2, rect.top + rect.height / 2];
  const [x, y] = center(origin);
  const axisStart = vertical ? 'top' : 'left';
  const axisEnd = vertical ? 'bottom' : 'right';
  const axisSize = vertical ? 'height' : 'width';
  const crossStart = vertical ? 'left' : 'top';
  const crossEnd = vertical ? 'right' : 'bottom';

  return items.filter(item => item !== target).map(item => {
    const bounds = item.getBoundingClientRect();
    const [cx, cy] = center(bounds);
    const primary = sign * (vertical ? cy - y : cx - x);
    const cross = Math.abs(vertical ? cx - x : cy - y);
    const gap = Math.max(0, origin[crossStart] - bounds[crossEnd], bounds[crossStart] - origin[crossEnd]);
    const aligned = origin[crossStart] < bounds[crossEnd] && bounds[crossStart] < origin[crossEnd];
    const overlap = Math.min(origin[axisEnd], bounds[axisEnd]) - Math.max(origin[axisStart], bounds[axisStart]);
    const advances = primary > 2 && overlap <= Math.min(origin[axisSize], bounds[axisSize]) / 4;
    // Prefer the next visual row/column over a much farther aligned control.
    return { item, advances, aligned, cross, score: primary + Math.min(gap * 2, 24) };
  }).filter(({ advances, aligned }) => advances && (!alignedOnly || aligned))
    .sort((a, b) => a.score - b.score || a.cross - b.cross)[0]?.item;
}
