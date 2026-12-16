function auditDocument(doc, mobile) {
  const issues = [], root = doc.documentElement, view = doc.defaultView;
  const ids = new Map();
  for (const el of doc.querySelectorAll('[id]')) {
    const id = el.getAttribute('id');
    if (id) ids.set(id, (ids.get(id) || 0) + 1);
  }
  for (const [id, count] of ids) {
    if (count > 1) issues.push('Duplicate id #' + CSS.escape(id) + ' on ' + count + ' elements. Use unique IDs and update references.');
  }
  if (root.scrollWidth > root.clientWidth) {
    issues.push('Horizontal document overflow: ' + root.scrollWidth + 'px of content in a ' + root.clientWidth + 'px viewport. Check fixed widths and wrapping.');
  }

  // Locate the element without copying field values or other screen content into the report.
  const location = el => {
    let path = '';
    for (let node = el; node; node = node.parentElement) {
      const id = node.getAttribute('id');
      if (ids.get(id) === 1) return '#' + CSS.escape(id) + path;
      if (node === doc.body) return 'body' + path;
      let index = 1;
      for (let prev = node.previousElementSibling; prev; prev = prev.previousElementSibling) index++;
      path = ' > ' + node.localName + ':nth-child(' + index + ')' + path;
    }
    return path;
  };
  const report = (el, message) => issues.push(location(el) + ': ' + message);
  const styles = new Map();
  const style = el => {
    if (!styles.has(el)) styles.set(el, view.getComputedStyle(el));
    return styles.get(el);
  };
  const visible = el => {
    if (!el.getClientRects().length || style(el).visibility !== 'visible') return false;
    if (el.matches(':disabled') || el.closest('[hidden],[inert],[aria-disabled="true" i],button:disabled')) return false;
    for (let node = el; node; node = node.parentElement) {
      const css = style(node);
      if (css.opacity === '0' || css.contentVisibility === 'hidden' || css.clipPath === 'inset(50%)') return false;
    }
    return true;
  };

  // Look for naming text, not a field's current value or its list of options.
  const hasText = (el, referenced = false) => {
    if (!referenced && (el.matches('[hidden],[aria-hidden="true" i]') || style(el).display === 'none' || style(el).visibility !== 'visible')) return false;
    if (el.getAttribute('aria-label')?.trim() || el.getAttribute('alt')?.trim()) return true;
    if (el.matches('input,textarea,select,style,script,template')) return false;
    for (const child of el.childNodes) {
      if (child.nodeType === 3 && child.data.trim()) return true;
      if (child.nodeType === 1 && hasText(child, referenced)) return true;
    }
    return false;
  };
  const named = (el, field) => {
    // A directly referenced label can provide a name even when hidden.
    const refs = el.getAttribute('aria-labelledby');
    if (refs) for (const id of refs.trim().split(/\s+/)) {
      const label = doc.getElementById(id);
      if (label && hasText(label, true)) return true;
    }
    if (el.getAttribute('aria-label')?.trim()) return true;
    if (el.labels) for (const label of el.labels) if (hasText(label)) return true;
    if (el.matches('input')) {
      if (el.type === 'image') return el.alt.trim();
      if (el.type === 'submit' || el.type === 'reset') return !el.hasAttribute('value') || el.value.trim();
      if (el.type === 'button') return el.value.trim();
    }
    return !field && hasText(el);
  };

  // Computed sRGB colors only. Composite alpha before linearizing the channels.
  const rgb = color => {
    const match = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(color);
    return match && [+match[1], +match[2], +match[3], Number(match[4] ?? 1)];
  };
  const over = (front, back) => {
    if (!front || front[3] === 1) return front;
    if (!back || front[3] === 0) return back;
    const channel = i => front[i] * front[3] + back[i] * (1 - front[3]);
    return [channel(0), channel(1), channel(2), 1];
  };
  const luminance = color => {
    const linear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    return 0.2126 * linear(color[0] / 255) + 0.7152 * linear(color[1] / 255) + 0.0722 * linear(color[2] / 255);
  };
  const backgrounds = new Map();
  const background = el => {
    if (!el) return [255, 255, 255, 1]; // The viewer paints its iframes white.
    if (backgrounds.has(el)) return backgrounds.get(el);
    const css = style(el);
    let color = css.backgroundImage === 'none' ? rgb(css.backgroundColor) : null;
    if (color && color[3] < 1) color = over(color, background(el.parentElement));
    backgrounds.set(el, color);
    return color;
  };
  const contrast = el => {
    const placeholder = el.matches(':placeholder-shown') && el.getAttribute('placeholder')?.trim();
    const css = placeholder ? view.getComputedStyle(el, '::placeholder') : style(el);
    const kind = placeholder ? 'Placeholder contrast' : 'Text contrast';
    const bg = background(el), fg = rgb(css.color);
    let uncertain = !bg || !fg || Number(css.opacity) < 1;
    for (let node = el; node && !uncertain; node = node.parentElement) {
      const layer = style(node);
      uncertain = Number(layer.opacity) < 1 || layer.filter !== 'none' || layer.mixBlendMode !== 'normal';
    }
    if (uncertain) {
      report(el, kind + ' not measured. Check gradients, images, color spaces and compositing manually.');
      return;
    }
    const a = luminance(over(fg, bg)), b = luminance(bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(css.fontSize);
    const minimum = size >= 24 || (size >= 18.67 && Number(css.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio < minimum) report(el, kind + ' about ' + ratio.toFixed(2) + ':1. Aim for at least ' + minimum + ':1.');
  };
  const rendersText = el => {
    if (el.matches('textarea,input')) {
      if (el.matches(':placeholder-shown')) return el.getAttribute('placeholder')?.trim();
      if (el.matches('input') && /^(checkbox|radio|range|color|image)$/.test(el.type)) return false;
      return el.value.trim() || el.type === 'submit' || el.type === 'reset';
    }
    if (el.matches('select')) return el.selectedOptions.length > 0;
    if (el.matches('option,optgroup')) return false;
    for (const child of el.childNodes) if (child.nodeType === 3 && child.data.trim()) return true;
    return false;
  };

  const widgets = new Set('button link checkbox radio switch tab menuitem menuitemcheckbox menuitemradio textbox searchbox combobox listbox slider spinbutton'.split(' '));
  const largeEnough = rect => rect.width >= 44 && rect.height >= 44;
  const largeLabel = label => visible(label) && largeEnough(label.getBoundingClientRect());
  let mainHeading = false, previousLevel = 0;
  for (const el of doc.querySelectorAll('body,body *')) {
    const role = el.getAttribute('role');
    const native = el.matches('button,a[href],input,select,textarea,details > summary:first-of-type');
    const control = native || widgets.has(role);
    const heading = el.matches('h1,h2,h3,h4,h5,h6,[role="heading"]');
    const image = el.matches('img,input[type="image"]');
    const text = rendersText(el);
    if (!(control || heading || image || text || el.hasAttribute('tabindex')) || !visible(el)) continue;
    if (el.closest('[aria-hidden="true" i]')) {
      if (el.tabIndex >= 0) report(el, 'Keyboard focus reaches aria-hidden content. Remove aria-hidden or make the section inert.');
      continue;
    }
    if (heading && !el.closest('dialog,[role="dialog"],[role="alertdialog"]')) {
      const level = Number(el.getAttribute('aria-level') || el.localName.slice(1));
      if (!Number.isInteger(level) || level < 1) report(el, 'Use a native heading or set a positive aria-level.');
      else {
        if (level === 1 && mainHeading) report(el, 'Keep one main h1 heading for the screen.');
        if (level === 1) mainHeading = true;
        if (previousLevel && level > previousLevel + 1) report(el, 'Heading skips from level ' + previousLevel + ' to ' + level + '. Check the outline.');
        previousLevel = level;
      }
      if (!named(el, false)) report(el, 'Give this heading a descriptive name.');
    }
    if (image && !el.hasAttribute('alt')) report(el, 'Missing alt. Describe the image or use alt="" for decoration.');
    if (el.tabIndex > 0) report(el, 'Remove positive tabindex and use document order for keyboard navigation.');
    if (control) {
      const field = el.matches('select,textarea') || (el.matches('input') && !/^(button|submit|reset|image|checkbox|radio|color|range)$/.test(el.type)) || /^(textbox|searchbox|combobox|listbox|slider|spinbutton)$/.test(role);
      if (!named(el, field)) report(el, 'Missing accessible name. Add an associated label, button text or an ARIA label.');
      if (el.tabIndex < 0) report(el, 'Outside the keyboard tab order. Check keyboard access or use a native control.');
      else if (!native) report(el, 'Check keyboard activation. An ARIA role alone does not provide native control behavior.');
      if (mobile) {
        const rect = el.getBoundingClientRect();
        if (!largeEnough(rect) && !Array.prototype.some.call(el.labels || [], largeLabel)) {
          report(el, 'Touch target is ' + Math.floor(rect.width) + ' x ' + Math.floor(rect.height) + 'px. Aim for at least 44 x 44px.');
        }
        if (field && parseFloat(style(el).fontSize) < 16) report(el, 'Form text is ' + style(el).fontSize + '. Use at least 16px on mobile.');
      }
    }
    if (text) contrast(el);
  }
  if (!mainHeading) issues.push('Document: add a visible h1 heading for this screen.');
  return issues;
}
