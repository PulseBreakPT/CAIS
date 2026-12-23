// Para as peças escritas sem React.
export const html = str => String(str ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const icon = (name, size = 20) => `<svg class="icon" aria-hidden="true" width="${size}" height="${size}"><use href="#i-${name}"/></svg>`;
