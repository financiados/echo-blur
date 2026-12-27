<p align="center">
  <img src="branding/echo-blur-banner-980x540.png" alt="Echo Blur Banner" width="820" />
</p>

# ECHO BLUR

Aplicación de escritorio para Windows diseñada para aplicar **motion blur fluido y cinematográfico** a tus clips de PC con aceleración por GPU.

## Características

- **Apertura directa en Videos**: al tocar **Elegir clips** abre automáticamente tu carpeta de Videos (y soporta arrastrar y soltar varios clips).
- **Motor de flujo óptico GPU**: soporte automático para **SVPFlow (OpenCL GPU)**, **RIFE (Vulkan GPU)** y **FFmpeg GPU** (`AMD AMF`, `NVIDIA NVENC`, `Intel QSV` con respaldo a `x264`).
- **Comparación en vivo**: alterná entre **Original** y **Con blur** en tiempo real.
- **Presets animados y control preciso**: `Suave (50%)`, `Medio (100%)`, `Fuerte (150%)`, `Extremo (200%)`, interpolación (`No`, `600`, `1200`, `2400`), FPS (`30`, `60`, `120`, `240`) y calidad (`Normal`, `Alta`, `Máxima`).
- **Sección interactiva Weightings**: visualizá y arrastrá puntos en el gráfico de pesos de cada frame, más soporte para **Export / Import** (`.json` y `.cfg`) y carpeta de configuraciones.
- **Configuración avanzada**: curvas (`Equal`, `Gaussian sym`, `Vegas`, `Pyramid`, `Gaussian`, `Ascending`, `Descending`, `Gaussian reverse`), `Blur gamma`, `Timescale`, `Deduplicate`, parámetros `SVP` y `RIFE`, nombres detallados y conservación de fechas.

## Descargar el `.exe`

Entrá a la pestaña **Releases** de este repositorio para descargar:
- `Echo Blur Setup 1.0.0.exe` (instalador para Windows)
- `Echo-Blur-Portable-1.0.0.exe` (versión portable sin instalación)

## Desarrollo y compilación local

```bash
npm install
npm start
npm run build
```
