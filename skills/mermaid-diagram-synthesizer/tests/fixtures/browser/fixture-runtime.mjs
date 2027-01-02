let configuration = { look: 'classic', theme: 'default' };
const palette = {
  default: { background: 'rgb(238,238,255)', foreground: 'rgb(20,20,32)' },
  dark: { background: 'rgb(28,32,40)', foreground: 'rgb(250,250,255)' },
  forest: { background: 'rgb(225,245,226)', foreground: 'rgb(12,42,16)' },
  neutral: { background: 'rgb(245,245,245)', foreground: 'rgb(25,25,25)' },
};
const escape = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export default {
  initialize(input) {
    configuration = {
      look: input.look === 'handDrawn' ? 'handDrawn' : 'classic',
      theme: Object.hasOwn(palette, input.theme) ? input.theme : 'default',
    };
  },
  render(id, source) {
    const colors = palette[configuration.theme];
    if (source.startsWith('fixture owners')) {
      const variant = source.slice('fixture owners'.length).trim();
      const edgeId = `${id}_edge`;
      const edgeOwner = variant === 'unknown-owner' ? 'caption' : 'edge';
      const edgeOwnerId = variant === 'missing-edge' ? 'absent-edge' : edgeId;
      const titleOwnerId = variant === 'wrong-root' ? 'another-svg' : id;
      const edgeX = ['clipped-edge', 'skew-clipped'].includes(variant)
        ? 365
        : ['node-overlap', 'label-overlap'].includes(variant)
          ? 20
          : 163;
      const edgeY = variant === 'node-overlap' ? 100 : variant === 'label-overlap' ? 28 : 63;
      const titleX = variant === 'clipped-title' ? 365 : 20;
      const nodeOwner =
        variant === 'conflicting-node'
          ? ` data-label-owner="title" data-label-owner-id="${id}"`
          : '';
      const edgeOwnership =
        variant === 'unbound-edge'
          ? ''
          : ` data-label-owner="${edgeOwner}" data-label-owner-id="${edgeOwnerId}"`;
      const path = `<path id="${edgeId}" data-source="a" data-target="b" d="M140 78 L220 78" fill="none" stroke="black"/>`;
      const dimensions =
        variant === 'slice'
          ? 'width="380" height="140" viewBox="0 0 380 280" preserveAspectRatio="xMidYMid slice"'
          : 'width="760" height="280" viewBox="0 0 380 140"';
      const style = variant.startsWith('skew')
        ? ' style="transform:skewX(20deg);transform-origin:0 0"'
        : '';
      return Promise.resolve({
        svg: `<svg id="${id}" xmlns="http://www.w3.org/2000/svg" ${dimensions}${style} role="graphics-document" aria-labelledby="${id}_title"><title id="${id}_title">Synthetic owned-label fixture</title><g font-family="sans-serif" font-size="16"><g class="node" data-node-id="a"><rect x="20" y="50" width="120" height="56" fill="white"/><text id="${id}_node_label" x="35" y="83" fill="black"${nodeOwner}>Input</text></g><g class="node" data-node-id="b"><rect x="220" y="50" width="120" height="56" fill="white"/><text x="235" y="83" fill="black">Output</text></g>${path}${variant === 'duplicate-edge' ? path : ''}<text id="${id}_edge_label" x="${edgeX}" y="${edgeY}" fill="black"${edgeOwnership}>Next</text><text id="${id}_title_label" x="${titleX}" y="28" fill="black" data-label-owner="title" data-label-owner-id="${titleOwnerId}">Diagram title</text></g></svg>`,
      });
    }
    const fill = source === 'fixture contrast' ? colors.background : colors.foreground;
    const secondX = source === 'fixture overlap' ? 100 : 220;
    const firstWidth = source === 'fixture clipping' ? 15 : 120;
    const drift = source === 'fixture drift' ? 8 : 0;
    const label = source.startsWith('fixture') ? 'Input' : source;
    const role =
      source === 'fixture wrong-role' ? 'document graphics-document' : 'graphics-document document';
    const nodes =
      source === 'fixture empty'
        ? ''
        : `<g class="node" data-node-id="a"><rect x="20" y="20" width="${firstWidth}" height="56" fill="${colors.background}"/><text x="35" y="53" fill="${fill}" font-size="16">${escape(label)}</text></g><g class="node" data-node-id="b"><rect x="${secondX}" y="20" width="120" height="56" fill="${colors.background}"/><text x="${secondX + 15}" y="53" fill="${fill}" font-size="16">Output</text></g>`;
    const handDrawn =
      configuration.look === 'handDrawn'
        ? `<path d="M20 20 L141 19 L140 77 L19 76 Z M220 20 L341 19 L340 77 L219 76 Z" fill="none" stroke="${colors.foreground}"/>`
        : '';
    const injection = source.startsWith('unsafe:')
      ? '<foreignObject x="0" y="0" width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></div></foreignObject>'
      : '';
    return Promise.resolve({
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="110" viewBox="0 0 380 110" role="${role}" aria-labelledby="${id}_title" aria-describedby="${id}_desc"><title id="${id}_title">Synthetic audit fixture</title><desc id="${id}_desc">Two separated rectangular nodes connected at their perimeters.</desc><g font-family="sans-serif">${nodes}<path data-source="a" data-target="b" d="M${140 + drift} 48 L${secondX} 48" fill="none" stroke="${colors.foreground}"/>${handDrawn}${injection}</g></svg>`,
    });
  },
};
