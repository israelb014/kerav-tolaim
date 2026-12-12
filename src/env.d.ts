declare const __APP_VERSION__: string;
interface Window {
  desktop?: {
    checkUpdates(): void; installUpdate(): void; restart(): void; quit(): void;
    onUpdate(cb: (u: { version: string }) => void): void;
    onReady(cb: () => void): void;
    onProgress(cb: (p: number) => void): void;
    onError(cb: () => void): void;
    toggleFullscreen(): void;
  };
  Capacitor?: any;
  __kt?: any;
}
