/**
 * Motor de reconocimiento de señas de Signy.
 *
 *   MediaPipe ──► GrabadorCaptura ──► CapturaCruda ──┬─► ClasificadorSenas (modelo de ml/entrenar.py)
 *   (landmarks)   (frames nuevos)     (sin pérdida)   └─► muestras_sena (dataset para entrenar)
 *
 * Flujo de entrenamiento del clasificador: ver ml/README.md.
 */
export * from './tipos';
export * from './captura';
export * from './clasificador';
export * from './dataset';
export * from './dibujo';
export * from './seguimiento';
export * from './retroalimentacion';
export {
  MediaPipeManosService, URL_WASM_MEDIAPIPE, URL_MODELO_MANOS, RUTA_WASM_LOCAL, RUTA_MODELO_LOCAL, VERSION_TASKS_VISION,
} from './mediapipe-manos.service';
export { ReconocedorSenasService, RUTA_MODELO_CLASIFICADOR, UMBRAL_APROBACION } from './reconocedor.service';
export type { EvaluacionSena, FuenteEvaluacion } from './reconocedor.service';
// Avatar 3D: solo la configuración (sin three.js). El renderizador se importa aparte, con import(), desde
// './avatar/renderizador-3d' para que three.js no se descargue en el resto de la app.
export * from './avatar/config';

