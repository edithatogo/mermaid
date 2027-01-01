import { getConfig } from '../../config.js';
import type { DiagramStylesProvider } from '../../diagram-api/types.js';
import { getThemeVariables } from '../../themes/theme-default.js';
import { cleanAndMerge } from '../../utils.js';

type ThemeVariables = ReturnType<typeof getThemeVariables>;

export const getCarepathTheme = (): ThemeVariables =>
  cleanAndMerge(getThemeVariables(), getConfig().themeVariables);

const styles: DiagramStylesProvider = (theme: ThemeVariables = getCarepathTheme()) => `
  .carepath-node-shape {
    fill: ${theme.primaryColor};
    stroke: ${theme.primaryBorderColor};
    stroke-width: 1.5px;
  }
  .carepath-root[data-look="handDrawn"] .carepath-node-shape {
    stroke: none;
  }
  .carepath-node-label {
    fill: ${theme.primaryTextColor};
  }
  .carepath-edge-label, .carepath-title {
    fill: ${theme.textColor};
  }
  .carepath-title {
    font-weight: bold;
  }
  .carepath-edge {
    fill: none;
    stroke: ${theme.lineColor};
    stroke-width: 1.5px;
  }
  .carepath-arrow {
    fill: ${theme.lineColor};
    stroke: none;
  }
`;

export default styles;
