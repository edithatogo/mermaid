export interface CarepathTheme {
  primaryColor: string;
  primaryTextColor: string;
  primaryBorderColor: string;
  lineColor: string;
}

export default function styles(theme: CarepathTheme): string {
  return `
    .carepath-box { fill: ${theme.primaryColor}; stroke-width: 1.5px; }
    .carepath-label { fill: ${theme.primaryTextColor}; }
    .carepath-edge { fill: none; stroke: ${theme.lineColor}; stroke-width: 1.5px; }
    .carepath-arrow { fill: ${theme.lineColor}; stroke: none; }
    .carepath-rough path { fill: none; stroke: ${theme.primaryBorderColor}; }
  `;
}
