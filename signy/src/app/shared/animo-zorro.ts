/**
 * Ánimo del Zorrito Signy según cómo va tu racha, al estilo del búho de
 * Duolingo: contento si ya practicaste hoy, serio si todavía no, enojado si
 * la racha se apaga esta noche, triste si se cortó, etc.
 *
 * Es una función pura (no lee la hora ni la base de datos por su cuenta) para
 * poder probar cada caso; Home le pasa las stats, la fecha de hoy y de ayer
 * (día LOCAL, ver ContenidoService.fechaHoy) y la hora actual.
 */
import { UserStats } from '../data/db-types';

export type EstadoZorro = 'feliz' | 'serio' | 'enojado' | 'triste' | 'congelado' | 'cansado';

export interface AnimoZorro {
  estado: EstadoZorro;
  /** Ruta de la cara del zorrito en src/assets. */
  imagen: string;
  /** Texto alternativo de la imagen (lectores de pantalla). */
  descripcion: string;
  /** Lo que "dice" el zorrito en el globo de diálogo. */
  mensaje: string;
}

/** Desde esta hora, si la racha sigue sin practicarse, el zorrito se enoja.
 * Coincide con la primera alerta de "vas a perder la racha" (NotificationsService). */
export const HORA_RACHA_EN_PELIGRO = 21;

/**
 * Qué cara usa cada estado. Las de enojado y cansado todavía no existen: cuando
 * estén, se dejan en signy/resources/zorro/, se corre
 * resources/generar_estados_zorro.py y se cambia aquí su línea.
 */
const CARA: Record<EstadoZorro, string> = {
  feliz: 'feliz',
  serio: 'serio',
  enojado: 'serio',
  triste: 'triste',
  congelado: 'congelado',
  cansado: 'triste',
};

const DESCRIPCION: Record<EstadoZorro, string> = {
  feliz: 'Signy, el zorrito, está feliz',
  serio: 'Signy, el zorrito, te mira serio',
  enojado: 'Signy, el zorrito, está molesto',
  triste: 'Signy, el zorrito, está triste',
  congelado: 'Signy, el zorrito, tiene frío pero sonríe',
  cansado: 'Signy, el zorrito, está cansado',
};

/** Qué cara (imagen) usa un estado: 'enojado' -> 'serio' mientras no tenga la suya. */
export function caraZorro(estado: EstadoZorro): string {
  return CARA[estado];
}

/** Ruta de la cara del zorrito para un estado, dentro de la app. */
export function imagenZorro(estado: EstadoZorro): string {
  return `assets/img/zorro/${CARA[estado]}.webp`;
}

/** Nombre del recurso de Android (res/drawable-nodpi) para el ícono grande de una notificación. */
export function iconoNotificacionZorro(estado: EstadoZorro): string {
  return `zorro_${CARA[estado]}`;
}

function dias(n: number): string {
  return n === 1 ? '1 día' : `${n} días`;
}

/** "125" -> "2 horas"; "40" -> "40 minutos"; "1" -> "1 minuto". */
function tiempo(minutos: number): string {
  if (minutos >= 60) {
    const horas = Math.round(minutos / 60);
    return horas === 1 ? '1 hora' : `${horas} horas`;
  }
  return minutos === 1 ? '1 minuto' : `${minutos} minutos`;
}

function animo(estado: EstadoZorro, mensaje: string): AnimoZorro {
  return { estado, imagen: imagenZorro(estado), descripcion: DESCRIPCION[estado], mensaje };
}

export interface DatosAnimoZorro {
  stats: UserStats;
  /** Día local de hoy y de ayer, 'YYYY-MM-DD'. */
  hoy: string;
  ayer: string;
  ahora: Date;
  /** Minutos que faltan para recuperar una vida (ContenidoService.minutosParaProximaVida). */
  minutosParaProximaVida: number;
}

export function calcularAnimoZorro({ stats, hoy, ayer, ahora, minutosParaProximaVida }: DatosAnimoZorro): AnimoZorro {
  const racha = stats.racha_actual ?? 0;
  const ultima = stats.ultima_fecha_practica;

  if (ultima === hoy) {
    return racha > 1
      ? animo('feliz', `¡Bien ahí! Tus ${dias(racha)} de racha están a salvo hoy.`)
      : animo('feliz', '¡Lección lista! Vuelve mañana para sumar otro día de racha.');
  }

  if ((stats.vidas ?? 5) <= 0) {
    return minutosParaProximaVida > 0
      ? animo('cansado', `Uf, te quedaste sin vidas. La próxima llega en ${tiempo(minutosParaProximaVida)}.`)
      : animo('cansado', 'Uf, te quedaste sin vidas. Tu próxima vida está por llegar.');
  }

  if (!ultima) {
    return animo('feliz', '¡Hola! Haz tu primera lección y empieza tu racha.');
  }

  if (racha <= 0) {
    return animo('triste', 'Se cortó tu racha... pero hoy puedes empezar una nueva.');
  }

  // La racha sigue viva aunque la última práctica fue antes de ayer: la
  // cubrió un congelador (ContenidoService.evaluarRachaSiCorresponde).
  if (ultima < ayer) {
    return animo('congelado', '¡Uf! Un congelador salvó tu racha. Practica hoy para no gastar otro.');
  }

  if (ahora.getHours() >= HORA_RACHA_EN_PELIGRO) {
    const medianoche = new Date(ahora);
    medianoche.setHours(24, 0, 0, 0);
    const minutos = Math.max(1, Math.round((medianoche.getTime() - ahora.getTime()) / 60000));
    return animo('enojado', `¡Oye! Quedan ${tiempo(minutos)} y tu racha de ${dias(racha)} se apaga.`);
  }

  return animo('serio', `Todavía no haces tu lección de hoy. Tu racha de ${dias(racha)} te espera.`);
}

// ---------------------------------------------------------------------------
// Plan del ícono de la app
// ---------------------------------------------------------------------------

export interface TramoPlanZorro {
  /** Desde cuándo va esta cara (epoch en ms). */
  desde: number;
  estado: EstadoZorro;
  /** Cara (imagen / ícono) de ese estado. */
  cara: string;
}

export interface DatosPlanZorro {
  stats: UserStats;
  ahora: Date;
  minutosParaProximaVida: number;
  /** Cuántos días hacia adelante se planifica (por defecto 3). */
  dias?: number;
}

/** Fecha LOCAL 'YYYY-MM-DD' (mismo cálculo que ContenidoService.fechaHoy). */
function fechaLocal(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dia}`;
}

/** Fecha 'YYYY-MM-DD' -> Date a la hora indicada (local). */
function enFecha(fecha: string, hora: number, minuto = 0, segundo = 0): Date {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(y, m - 1, d, hora, minuto, segundo);
}

function sumarDias(fecha: string, dias: number): string {
  const d = enFecha(fecha, 12); // mediodía: a salvo del cambio de horario
  d.setDate(d.getDate() + dias);
  return fechaLocal(d);
}

function diasEntre(desde: string, hasta: string): number {
  return Math.round((enFecha(hasta, 12).getTime() - enFecha(desde, 12).getTime()) / 86400000);
}

/**
 * Cómo quedarían las stats un día `hoy` del futuro si el usuario NO practica
 * hasta entonces: replica ContenidoService.evaluarRachaSiCorresponde (los días
 * sin practicar se cubren con congeladores y, si no alcanzan, la racha vuelve a 0).
 */
function statsSinPracticar(stats: UserStats, hoy: string): UserStats {
  const ultima = stats.ultima_fecha_practica;
  const racha = stats.racha_actual ?? 0;
  if (!ultima || ultima >= hoy || racha === 0) return stats;
  const evaluada = stats.racha_evaluada_hasta;
  const ultimoDiaEvaluado = evaluada && evaluada > ultima ? evaluada : ultima;
  const diasPerdidos = diasEntre(ultimoDiaEvaluado, hoy) - 1;
  if (diasPerdidos <= 0) return stats;
  const congeladores = stats.racha_congeladores ?? 0;
  return congeladores >= diasPerdidos
    ? { ...stats, racha_congeladores: congeladores - diasPerdidos, racha_evaluada_hasta: hoy }
    : { ...stats, racha_actual: 0, racha_evaluada_hasta: hoy };
}

/**
 * Plan de caras para el ícono de la app desde ahora hasta dentro de `dias` días,
 * suponiendo que el usuario no practica (si practica, la app manda un plan nuevo).
 * Se evalúa el ánimo en cada momento en que puede cambiar: ahora, a las 21:00,
 * pasada la medianoche y cuando se recupera una vida. Solo se devuelven los
 * momentos en que la CARA cambia, para no cambiar el ícono por nada.
 */
export function planAnimoZorro({ stats, ahora, minutosParaProximaVida, dias = 3 }: DatosPlanZorro): TramoPlanZorro[] {
  const hoy = fechaLocal(ahora);
  const vidaEn = (stats.vidas ?? 5) <= 0 && minutosParaProximaVida > 0
    ? ahora.getTime() + minutosParaProximaVida * 60000
    : null;

  const momentos = new Set<number>([ahora.getTime()]);
  if (vidaEn !== null) momentos.add(vidaEn);
  for (let d = 0; d <= dias; d++) {
    const fecha = sumarDias(hoy, d);
    if (d > 0) momentos.add(enFecha(fecha, 0, 0, 30).getTime()); // recién pasada la medianoche
    momentos.add(enFecha(fecha, HORA_RACHA_EN_PELIGRO).getTime());
  }

  const plan: TramoPlanZorro[] = [];
  for (const t of [...momentos].filter(m => m >= ahora.getTime()).sort((a, b) => a - b)) {
    const instante = new Date(t);
    const hoyT = fechaLocal(instante);
    let statsT = statsSinPracticar(stats, hoyT);
    let minutosVida = Math.max(0, Math.round(minutosParaProximaVida - (t - ahora.getTime()) / 60000));
    if (vidaEn !== null && t >= vidaEn) {
      statsT = { ...statsT, vidas: Math.max(statsT.vidas ?? 0, 1) };
      minutosVida = 0;
    }
    const { estado } = calcularAnimoZorro({
      stats: statsT, hoy: hoyT, ayer: sumarDias(hoyT, -1), ahora: instante, minutosParaProximaVida: minutosVida,
    });
    const cara = CARA[estado];
    if (plan.length && plan[plan.length - 1].cara === cara) continue;
    plan.push({ desde: t, estado, cara });
  }
  return plan;
}
