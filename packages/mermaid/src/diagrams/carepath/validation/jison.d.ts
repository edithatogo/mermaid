// The existing Jison Vite transformer is used only to exercise real legacy
// diagrams in this validation project. Declare the installed generator surface
// that .build/jisonTransformer.ts actually calls; production Carepath uses Chevrotain.
declare module 'jison' {
  const jison: {
    Generator: new (
      source: string,
      options: { moduleType: 'js'; 'token-stack': boolean }
    ) => {
      generate(options: { moduleMain: string }): string;
    };
  };
  export default jison;
}
