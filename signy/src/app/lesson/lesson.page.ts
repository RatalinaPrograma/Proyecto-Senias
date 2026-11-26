import { Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AlertController, IonicModule } from '@ionic/angular';
import { ActivatedRoute, Router } from '@angular/router';
import { SupabaseService } from '../services/supabase';
import { ContenidoService } from '../services/contenido';
import { PreferenciasVideoService } from '../services/preferencias-video';
import { IconoAppService } from '../services/icono-app';
import { TtsService } from '../services/tts';
import { Nivel, Subnivel, Sena, RachaHistorialDia } from '../data/db-types';
import { SenaIconComponent } from '../shared/sena-icon/sena-icon.component';
import { CachedSrcDirective } from '../shared/cached-src.directive';
import { esVideoMp4 } from '../shared/media-utils';
import { GifTileComponent } from '../shared/gif-tile/gif-tile.component';
import { RachaCalendarComponent, DiaRachaVista } from '../shared/racha-calendar/racha-calendar.component';
import { ImageCacheService } from '../services/image-cache';
import { BotonAtrasService } from '../services/boton-atras';
import { addIcons } from 'ionicons';
import { close, heart, checkmarkCircle, closeCircle, camera, videocam, volumeHigh, snowOutline, trophy, sparklesOutline, sparkles, checkmarkSharp, closeSharp, volumeMediumOutline, arrowForward } from 'ionicons/icons';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import {
  ControlFramesVideo,
  GrabadorCaptura,
  MediaPipeManosService,
  ReconocedorSenasService,
  Retroalimentacion,
  UMBRAL_APROBACION,
} from '../motor-senas';

addIcons({
  close, heart, 'checkmark-circle': checkmarkCircle, 'close-circle': closeCircle, camera, videocam, 'volume-high': volumeHigh,
  'snow-outline': snowOutline, trophy, 'sparkles-outline': sparklesOutline, sparkles, 'checkmark-sharp': checkmarkSharp,
  'close-sharp': closeSharp, 'volume-medium-outline': volumeMediumOutline, 'arrow-forward': arrowForward,
});

type Fase = 'cargando' | 'flash' | 'match' | 'quiz' | 'record' | 'complete' | 'nivel' | 'racha' | 'sinvidas' | 'error';

/** Fases con la lección a medio hacer: salir de ellas pide confirmación. */
const FASES_EN_CURSO: readonly Fase[] = ['flash', 'match', 'quiz', 'record'];

interface Par { palabra: string; senaId: number; seed: number; videoUrl: string | null; esDecoy?: boolean; }
interface Pregunta { palabra: string; senaId: number; opciones: string[]; seed: number; videoUrl: string | null; }

const MENSAJES_OK = ['¡Mano correcta!', '¡Excelente forma!', '¡Así se hace!'];

/** Mensaje corto y variable para la pantalla de "lección superada" — antes
 * era un texto fijo, ahora rota para que no se sienta repetitivo lección
 * tras lección. */
const MENSAJES_LECCION = [
  'Cachai cada vez más señas. 🤟',
  'Una lección menos, un paso más cerca. 🦊',
  '¡Se nota la práctica!',
  'Tus manos están aprendiendo rápido. 👏',
  'Directo a la próxima. 🔥',
];

/** Frase para la pantalla de nivel completado — un logro más grande que
 * una lección normal, así que el tono es un poco más "arriba". */
const MENSAJES_NIVEL = [
  '¡Un nivel entero abajo! Nada te detiene. 🏆',
  'De principio a fin, sin dejar nada pendiente. 🦊',
  'Así se construye el dominio de una lengua. 🤟',
  '¡Otro paso gigante en tu camino con LSCh!',
];

/** Frase corta y variable para la pantalla de racha activada — se elige una
 * al azar cada vez, para que no se sienta repetitivo día tras día. */
const MENSAJES_RACHA = [
  'Un día más, una razón más para seguir. 🔥',
  '¡Imparable! Nadie te para ahora. 🦊',
  'Cada día cuenta — y hoy contó.',
  'Así se construye un hábito de verdad. 🔥',
  'Otra piedrita más en el camino. 🧱',
  'Tus manos ya saben que hoy tocaba. 🤟',
];

@Component({
  selector: 'app-lesson',
  standalone: true,
  imports: [CommonModule, IonicModule, SenaIconComponent, CachedSrcDirective, GifTileComponent, RachaCalendarComponent],
  templateUrl: './lesson.page.html',
  styleUrls: ['./lesson.page.scss'],
})
export class LessonPage implements OnInit, OnDestroy {
  @ViewChild('video') videoRef?: ElementRef<HTMLVideoElement>;

  /** Referencia al helper compartido para poder llamarlo desde el template. */
  esVideoMp4 = esVideoMp4;

  fase: Fase = 'cargando';
  errorMsg = '';

  // ---- barra de carga: progreso real (0-100) repartido entre las etapas
  // de ngOnInit, no una animación decorativa ----
  cargaProgreso = 0;
  cargaMensaje = 'Preparando tu lección…';

  userId = '';
  nivel!: Nivel;
  subnivel!: Subnivel;
  senas: Sena[] = [];
  /** Señas de lecciones previas que se repasan en el emparejar. */
  private repaso: Sena[] = [];
  /** Solo 1.1: videos de otras señas que no tienen palabra (para confundir). */
  private senuelos: Sena[] = [];

  vidas = 5;
  xpGanado = 0;
  esRepasoSubnivel = false;

  // ---- flashcards ----
  flashIndex = 0;
  flipped = false;

  // ---- match ----
  manos: Par[] = [];
  palabrasMezcladas: Par[] = [];
  selMano: Par | null = null;
  selPalabra: string | null = null;
  emparejados: string[] = [];
  matchMal = false;

  // Si el subnivel tiene muchas señas, se reparten en tandas de a
  // TAMANO_RONDA para que cada tile del emparejar quepa grande y legible
  // en vez de apretar todo en una sola pantalla.
  private readonly TAMANO_RONDA = 4;
  private rondas: Par[][] = [];
  rondaActual = 0;

  // ---- quiz ----
  preguntas: Pregunta[] = [];
  qi = 0;
  seleccionada: string | null = null;
  estado: 'correcto' | 'incorrecto' | null = null;

  /** palabra -> ícono de concepto (emoji), para mostrar junto al texto en
   * emparejar y en las opciones del quiz. Ver comentario en Sena.icono. */
  private mapaIconos = new Map<string, string | null>();

  // ---- repaso: preguntas falladas en la ronda principal, que hay que
  // volver a responder al final hasta acertarlas ----
  modoRepaso = false;
  private preguntasFalladas: Pregunta[] = [];

  // Minutos que faltan para recuperar la próxima vida (0 si no aplica)
  minutosParaVida = 0;

  // ---- lección completa (pantalla base, siempre se muestra) ----
  mensajeLeccion = MENSAJES_LECCION[Math.floor(Math.random() * MENSAJES_LECCION.length)];

  // ---- nivel completado (pantalla de celebración al terminar TODAS las
  // lecciones de un nivel — solo la primera vez que pasa, no de nuevo si
  // se repasa algo dentro de un nivel ya completo) ----
  hayNivelParaCelebrar = false;
  mensajeNivel = '';

  // ---- racha activada (pantalla de celebración al terminar la primera
  // lección del día) ----
  private practicoAntesHoy = false;
  private congeladoresAlEntrar = 0;
  hayRachaParaCelebrar = false;
  racha = 0;
  congeladorGanadoHoy = false;
  semanaCalendario: DiaRachaVista[] = [];
  primerNombre = '';
  mensajeRacha = '';
  // Confetti compartido entre las pantallas de "lección", "nivel" y
  // "racha" — es puramente decorativo, no hace falta un set por pantalla.
  readonly confeti = Array.from({ length: 16 }, (_, i) => ({
    left: Math.round(Math.random() * 92) + 4,
    delay: `${(Math.random() * 0.6).toFixed(2)}s`,
    color: ['#F2701A', '#FF9A52', '#2CA6A4', '#F7F5F0'][i % 4],
  }));
  // Versión más liviana para "lección completa" (pasa más seguido que
  // "nivel" o "racha", así que un confetti más discreto se siente mejor).
  // Se calcula una sola vez acá, no con .slice() en el template, para que
  // no se reinicie la animación en cada detección de cambios de Angular.
  readonly confetiLeccion = this.confeti.slice(0, 8);

  get textoBotonRacha(): string {
    return this.primerNombre
      ? `¡Nada detiene a ${this.primerNombre.toUpperCase()}!`
      : '¡Sigue así, no te detengas!';
  }

  // ---- cámara y reconocimiento de señas (MediaPipe + motor-senas) ----
  camStage: 'idle' | 'requesting' | 'denied' | 'countdown' | 'recording' | 'result' = 'idle';
  camCount = 3;
  camScore = 0;
  camPassed = false;
  camMsg = '';
  /** Qué motor decidió el resultado (para el texto bajo el puntaje). */
  camFuente: 'clasificador' | 'deteccion' = 'deteccion';
  /** Qué cambiar para lograr la seña (pistas concretas, ver motor-senas/retroalimentacion.ts). */
  camRetro: Retroalimentacion | null = null;
  /** Seguridad mínima (en %) con que se aprueba la seña, para mostrarla al alumno. */
  readonly pctAprobacion = Math.round(UMBRAL_APROBACION * 100);

  get camEmoji(): string {
    if (!this.camPassed) return '🤔';
    switch (this.camRetro?.nivel) {
      case 'perfecta': return '🏆';
      case 'excelente': return '🌟';
      default: return '✅';
    }
  }
  /** En vivo, durante la cuenta regresiva y la grabación: si se ve la mano (null = aún no se sabe). */
  camManoVisible: boolean | null = null;
  /** Mostrar otra vez el video de la seña en la pantalla de resultado, para comparar antes de reintentar. */
  camVerVideo = false;
  private framesSeguidosManos = 0;
  private stream: MediaStream | null = null;
  private rafId = 0;
  private intervaloCuenta: ReturnType<typeof setInterval> | null = null;
  private handLandmarker: HandLandmarker | null = null;
  private readonly controlFrames = new ControlFramesVideo(45); // ~22 FPS máx para no saturar CPU/GPU
  private readonly grabador = new GrabadorCaptura();
  private destruida = false;
  private readonly ngZone = inject(NgZone);

  // ---- salir de la lección (botón atrás del teléfono y la X) ----
  private readonly alertCtrl = inject(AlertController);
  private readonly preferenciasVideo = inject(PreferenciasVideoService);
  /** Para que el ícono del zorrito se ponga feliz apenas terminas la lección. */
  private readonly iconoApp = inject(IconoAppService);
  /** Emparejar: todas las señas en movimiento a la vez (Ajustes → Rendimiento). */
  animarTodas = true;
  private readonly atras = inject(BotonAtrasService).paraPantalla(() => this.alPresionarAtras());
  private alertaSalida: HTMLIonAlertElement | null = null;
  /** Mientras se guarda el progreso final no se puede salir a medias. */
  private finalizando = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private supabaseService: SupabaseService,
    private contenidoService: ContenidoService,
    private ttsService: TtsService,
    private imageCacheService: ImageCacheService,
    private mediaPipe: MediaPipeManosService,
    private reconocedor: ReconocedorSenasService
  ) {}

  async ngOnInit() {
    try {
      // El caché de medios es permanente en disco (no se purga al salir de
      // una lección), así que si el usuario ya vio este subnivel antes la
      // precarga de abajo no vuelve a gastar datos: solo lee de disco.
      this.cargaProgreso = 5;
      void this.preferenciasVideo.animarTodas().then((v) => (this.animarTodas = v));

      const subnivelId = Number(this.route.snapshot.paramMap.get('subnivelId'));

      const { user } = await this.supabaseService.getUsuarioLocal();
      if (!user) { this.router.navigate(['/auth/login']); return; }
      this.userId = user.id;
      this.cargaProgreso = 10;

      const subnivel = await this.contenidoService.getSubnivelPorId(subnivelId);
      if (!subnivel) { this.fase = 'error'; this.errorMsg = 'Esta lección no existe.'; return; }
      this.subnivel = subnivel;
      this.cargaProgreso = 20;
      this.cargaMensaje = 'Cargando nivel…';

      // El pool de palabras del quiz se trae acá, en paralelo con lo demás,
      // en vez de en serie justo antes de arrancar las flashcards.
      const [nivel, senas, stats, pool, perfilRes, repaso] = await Promise.all([
        this.contenidoService.getNivelPorId(subnivel.nivel_id),
        this.contenidoService.getSenas(subnivelId),
        this.contenidoService.getMisStats(this.userId),
        this.contenidoService.getPoolDePalabras(),
        this.supabaseService.getProfile(this.userId),
        this.contenidoService.getSenasDeRepaso(subnivel),
      ]);

      if (!nivel) { this.fase = 'error'; this.errorMsg = 'No se encontró la categoría de esta lección.'; return; }
      if (!senas.length) { this.fase = 'error'; this.errorMsg = 'Esta lección todavía no tiene señas cargadas.'; return; }

      this.nivel = nivel;
      this.senas = senas;
      // Tope de 6 repasos al azar para que el emparejar no se haga eterno en niveles avanzados
      this.repaso = this.mezclar(repaso).slice(0, 6);
      if (nivel.numero_nivel === 1 && subnivel.numero_subnivel === 1) {
        this.senuelos = await this.contenidoService.getSenasSenuelo(subnivel);
      }
      this.vidas = stats.vidas ?? 5;
      this.minutosParaVida = this.contenidoService.minutosParaProximaVida(stats);

      // Se guarda ANTES de terminar la lección: así, al terminar, sabemos si
      // esta fue la primera práctica del día (la que activa/sube la racha)
      // sin tener que volver a comparar fechas después de actualizar stats.
      this.practicoAntesHoy = stats.ultima_fecha_practica === this.contenidoService.fechaHoy();
      this.congeladoresAlEntrar = stats.racha_congeladores ?? 0;
      this.primerNombre = (perfilRes.data?.full_name ?? '').trim().split(/\s+/)[0] || '';
      this.cargaProgreso = 35;
      this.cargaMensaje = '¿Estás preparado?';

      // Precargar los GIFs/recursos del subnivel actual en segundo plano.
      // Suele ser la etapa más lenta y variable, así que se reparte el 35%-90%
      // de la barra proporcional a cuántos recursos van descargados. El
      // mensaje se mantiene simple y cercano, sin exponer detalles técnicos.
      const urlsMedia = [...senas, ...this.repaso, ...this.senuelos].map(s => s.video_url).filter((u): u is string => !!u);
      if (urlsMedia.length > 0) {
        await this.imageCacheService.precargarSubnivel(urlsMedia, (completados, total) => {
          this.cargaProgreso = 35 + Math.round((completados / total) * 55);
          this.cargaMensaje = this.cargaProgreso < 65 ? '¿Estás preparado?' : 'Ya casi estamos…';
        });
      } else {
        this.cargaProgreso = 90;
      }

      const pares: Par[] = [...senas, ...this.repaso].map((s, i) => ({ palabra: s.palabra, senaId: s.id, seed: this.nivel.id * 10 + i, videoUrl: s.video_url }));
      this.rondas = this.armarRondas(pares);
      this.cargarRonda(0);
      this.cargaMensaje = '¡Ya casi! Últimos detalles…';
      this.preguntas = this.construirPreguntas(pool);
      this.cargaProgreso = 100;

      // Mapa palabra -> ícono de concepto para mostrarlo junto al texto en
      // emparejar y en las opciones del quiz (las de la lección actual
      // pisan al pool por si acaso, ya que son la fuente más al día).
      this.mapaIconos = new Map(pool.map(p => [p.palabra, p.icono]));
      for (const s of senas) {
        if (s.icono) this.mapaIconos.set(s.palabra, s.icono);
      }

      this.fase = this.vidas <= 0 ? 'sinvidas' : 'flash';
    } catch (e) {
      console.error(e);
      this.fase = 'error';
      this.errorMsg = 'No se pudo cargar la lección. Revisa tu conexión.';
    }
  }

  ngOnDestroy() {
    this.destruida = true;
    // El HandLandmarker es compartido (MediaPipeManosService): no se cierra acá.
    this.detenerCamara();
    this.imageCacheService.liberarMemoriaRAM();
    this.ionViewWillLeave();
    this.alertaSalida?.dismiss().catch(() => {});
  }

  // ---------- Botón atrás y salida ----------
  ionViewWillEnter() {
    this.atras.activar();
  }

  ionViewWillLeave() {
    this.atras.desactivar();
  }

  /**
   * Botón atrás del teléfono y la X de la barra superior. Con la lección a
   * medio hacer pregunta antes de salir (el avance se perdería); en la carga,
   * los errores y las pantallas finales (el progreso ya quedó guardado) sale
   * directo.
   */
  alPresionarAtras(): boolean {
    if (this.finalizando) return true;
    if (FASES_EN_CURSO.includes(this.fase)) {
      void this.confirmarSalida();
    } else {
      this.salir();
    }
    return true;
  }

  private async confirmarSalida() {
    if (this.alertaSalida) return;
    // Una grabación que sigue corriendo detrás del aviso se evaluaría (y
    // registraría como intento fallido) sin que la persona esté haciendo la seña.
    this.pausarCamara();
    const alerta = await this.alertCtrl.create({
      header: '¿Salir de la lección?',
      message: 'Si sales ahora, perderás tu avance en esta lección y tendrás que empezarla de nuevo.',
      cssClass: 'signy-alert',
      buttons: [
        { text: 'Seguir practicando', role: 'cancel' },
        { text: 'Salir', role: 'destructive', handler: () => this.salir() },
      ],
    });
    this.alertaSalida = alerta;
    alerta.onDidDismiss().then(() => {
      if (this.alertaSalida === alerta) this.alertaSalida = null;
    });
    await alerta.present();
  }

  /** Si la app pasa a segundo plano a mitad de la grabación, se corta: al volver, se graba de nuevo. */
  @HostListener('document:visibilitychange')
  alCambiarVisibilidad() {
    if (document.hidden) this.pausarCamara();
  }

  /** Mezcla uniforme en O(N) con el algoritmo de Fisher-Yates. */
  private mezclar<T>(arr: readonly T[]): T[] {
    const copia = [...arr];
    for (let i = copia.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    return copia;
  }

  /** Hay señas con video en el emparejar: se avisa que se ven en movimiento al tocarlas. */
  get hayTilesConVideo(): boolean {
    return this.manos.some((m) => !!m.videoUrl);
  }

  // Sin esto, cada cambio de ronda recrea (y redecodifica el GIF de) los 4 tiles.
  trackPar = (_: number, p: Par) => p.senaId;

  private construirPreguntas(pool: { palabra: string; icono: string | null }[]): Pregunta[] {
    const palabras = pool.map(p => p.palabra);
    return this.senas.map((s, i) => {
      const distractores = this.mezclar(palabras.filter(w => w !== s.palabra)).slice(0, 3);
      const opciones = this.mezclar([...distractores, s.palabra]);
      return { palabra: s.palabra, senaId: s.id, opciones, seed: i, videoUrl: s.video_url };
    });
  }

  /** Ícono de concepto (emoji) para una palabra, si tiene uno cargado.
   * Se usa en emparejar y en las opciones del quiz para que alguien cuya
   * primera lengua es LSCh (y no el español) pueda reconocer el significado
   * por el dibujo, no solo por el texto escrito. */
  iconoDe(palabra: string): string | null {
    return this.mapaIconos.get(palabra) ?? null;
  }

  get preguntaActual(): Pregunta {
    return this.preguntas[this.qi];
  }

  get progresoPct(): number {
    return Math.round((this.qi / this.preguntas.length) * 100);
  }

  // ---------- Flashcards ----------
  voltear() {
    this.flipped = !this.flipped;
  }

  escucharPalabra() {
    this.ttsService.hablarSiHabilitado(this.userId, this.senas[this.flashIndex].palabra);
  }

  siguienteFlash() {
    if (this.flashIndex + 1 >= this.senas.length) {
      this.fase = 'match';
      return;
    }
    this.flashIndex++;
    this.flipped = false;
  }

  // ---------- Match ----------
  elegirMano(m: Par) {
    if (this.emparejados.includes(m.palabra)) return;
    this.selMano = m;
    this.evaluarMatch();
  }

  elegirPalabra(p: string) {
    if (this.emparejados.includes(p)) return;
    this.selPalabra = p;
    // Se lee la palabra al tocarla: es texto que ya está visible en
    // pantalla, así que no revela nada, solo refuerza la pronunciación.
    // (A propósito NO se hace lo mismo en elegirMano: ahí leer la palabra
    // asociada a la seña sería literalmente dar la respuesta del ejercicio.)
    this.ttsService.hablarSiHabilitado(this.userId, p);
    this.evaluarMatch();
  }

  private evaluarMatch() {
    if (!this.selMano || !this.selPalabra) return;
    if (this.selMano.palabra === this.selPalabra) {
      this.emparejados.push(this.selPalabra);
      this.selMano = null;
      this.selPalabra = null;
    } else {
      this.matchMal = true;
      setTimeout(() => {
        this.matchMal = false;
        this.selMano = null;
        this.selPalabra = null;
      }, 500);
    }
  }

  get matchCompleto(): boolean {
    return this.emparejados.length === this.palabrasMezcladas.length;
  }

  get totalRondas(): number {
    return this.rondas.length;
  }

  get hayMasRondas(): boolean {
    return this.rondaActual < this.rondas.length - 1;
  }

  private armarRondas(pares: Par[]): Par[][] {
    const mezclados = this.mezclar(pares);
    const rondas: Par[][] = [];
    for (let i = 0; i < mezclados.length; i += this.TAMANO_RONDA) {
      rondas.push(mezclados.slice(i, i + this.TAMANO_RONDA));
    }
    return rondas;
  }

  private cargarRonda(indice: number) {
    this.rondaActual = indice;
    const grupo = this.rondas[indice];

    this.manos = this.mezclar([...grupo, ...this.senuelosDeRonda()]);
    this.palabrasMezcladas = this.mezclar(grupo);
    this.emparejados = [];
    this.selMano = null;
    this.selPalabra = null;
    this.matchMal = false;
  }

  /** Manos extra sin palabra: ninguna palabra las empareja, así que tocarlas siempre da error. */
  private senuelosDeRonda(): Par[] {
    return this.mezclar(this.senuelos).slice(0, 3).map((s, i) => ({
      palabra: `__senuelo_${s.id}`,
      senaId: s.id,
      seed: 999 + i,
      videoUrl: s.video_url,
      esDecoy: true,
    }));
  }

  siguienteRondaOQuiz() {
    if (this.hayMasRondas) {
      this.cargarRonda(this.rondaActual + 1);
    } else {
      this.fase = 'quiz';
      // Pre-calienta MediaPipe y el clasificador en segundo plano mientras el usuario responde el quiz
      void this.inicializarMediaPipe();
      void this.actualizarCamConModelo();
    }
  }

  // ---------- Quiz ----------
  async elegirOpcion(opt: string) {
    if (this.estado) return;
    this.seleccionada = opt;
    // Se lee la opción tocada: es texto ya visible, no da pistas de cuál
    // es la correcta (todas las opciones se leen igual si las tocas).
    this.ttsService.hablarSiHabilitado(this.userId, opt);
    const correcto = opt === this.preguntaActual.palabra;

    if (correcto) {
      this.estado = 'correcto';
      // En la ronda de repaso no se vuelve a dar XP, ya se contó la primera vez.
      if (!this.modoRepaso) this.xpGanado += 10;
    } else {
      this.estado = 'incorrecto';

      if (!this.modoRepaso) {
        // Solo se pierde vida en la ronda principal. En repaso ya perdiste
        // la vida la primera vez; aquí solo estás reforzando.
        this.vidas = await this.contenidoService.descontarVida(this.userId, this.vidas);

        // Se guarda para volver a preguntarla al final, evitando duplicados.
        if (!this.preguntasFalladas.some(p => p.senaId === this.preguntaActual.senaId)) {
          this.preguntasFalladas.push(this.preguntaActual);
        }
      }
    }

    // Se registra en segundo plano, sin bloquear la interacción
    this.contenidoService.registrarIntento(this.userId, this.preguntaActual.senaId, correcto).catch(console.error);
  }

  siguientePregunta() {
    if (!this.modoRepaso && this.vidas <= 0) {
      // Se acaba de perder la última vida ahora mismo, así que faltan las
      // 4 horas completas de regeneración.
      this.minutosParaVida = 240;
      this.fase = 'sinvidas';
      return;
    }

    // En repaso, si la fallaste, te quedas en la MISMA pregunta hasta acertarla.
    if (this.modoRepaso && this.estado === 'incorrecto') {
      this.seleccionada = null;
      this.estado = null;
      return;
    }

    if (this.qi + 1 >= this.preguntas.length) {
      // Terminó la ronda principal y quedaron preguntas falladas: se arma
      // una ronda de repaso solo con esas, y hay que responderlas bien
      // para poder avanzar.
      if (!this.modoRepaso && this.preguntasFalladas.length > 0) {
        this.preguntas = [...this.preguntasFalladas];
        this.preguntasFalladas = [];
        this.modoRepaso = true;
        this.qi = 0;
        this.seleccionada = null;
        this.estado = null;
        return;
      }

      this.fase = 'record';
      void this.actualizarCamConModelo();
      return;
    }

    this.qi++;
    this.seleccionada = null;
    this.estado = null;
  }

  // ---------- Cámara y reconocimiento de señas ----------
  get senaCamara(): Sena {
    return this.senas[this.senas.length - 1];
  }

  /** El clasificador entrenado ya conoce esta seña (para la etiqueta "Evaluada con IA"). */
  camConModelo = false;

  private async actualizarCamConModelo() {
    const clf = await this.reconocedor.clasificador();
    this.camConModelo = !!clf?.conoce(this.senaCamara.id);
  }

  private async inicializarMediaPipe() {
    if (this.handLandmarker) return;
    try {
      this.handLandmarker = await this.mediaPipe.obtener();
    } catch (e) {
      // Sin MediaPipe (sin conexión la primera vez, WebView sin soporte) la
      // práctica igual se puede hacer: se evalúa como "sin manos detectadas".
      console.warn('Error al cargar MediaPipe en lección:', e);
    }
  }

  async iniciarCamara() {
    this.camStage = 'requesting';

    try {
      const promesaMediaPipe = this.inicializarMediaPipe();

      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 480, max: 640 },
            height: { ideal: 360, max: 480 },
            frameRate: { ideal: 24, max: 30 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        });
      }

      await promesaMediaPipe;

      // Se salió de la lección (o se pausó) mientras se pedía la cámara: no dejarla encendida.
      if (this.destruida || this.camStage !== 'requesting') {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      this.stream = stream;
      if (this.videoRef?.nativeElement) {
        this.videoRef.nativeElement.srcObject = this.stream;
        this.videoRef.nativeElement.setAttribute('playsinline', 'true');
        this.videoRef.nativeElement.setAttribute('webkit-playsinline', 'true');
        this.videoRef.nativeElement.muted = true;
        await this.videoRef.nativeElement.play().catch(() => {});
      }

      this.camStage = 'countdown';
      this.camManoVisible = null;
      this.framesSeguidosManos = 0;
      this.contarRegresiva();
      this.vigilarManos();
    } catch {
      this.camStage = 'denied';
    }
  }

  private contarRegresiva() {
    this.camCount = 3;
    this.detenerCuentaRegresiva();
    this.intervaloCuenta = setInterval(() => {
      this.camCount--;
      if (this.camCount <= 0) {
        this.detenerCuentaRegresiva();
        this.camStage = 'recording';
        this.grabar();
      }
    }, 800);
  }

  /**
   * Durante la cuenta regresiva revisa (sin grabar) si se ve la mano, para avisar
   * ANTES de que empiece la grabación ("no veo tu mano").
   */
  private vigilarManos() {
    this.ngZone.runOutsideAngular(() => {
      const loop = () => {
        if (this.camStage !== 'countdown') return;
        const video = this.videoRef?.nativeElement;
        const ahora = performance.now();
        if (video && video.videoWidth > 0 && this.handLandmarker && this.controlFrames.esFrameNuevo(video, ahora)) {
          try {
            const results = this.handLandmarker.detectForVideo(video, this.controlFrames.marcaDeTiempo(ahora));
            this.actualizarIndicadorManos(!!results?.landmarks?.length);
          } catch {
            // un frame que MediaPipe no pudo procesar no cambia el indicador
          }
        }
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    });
  }

  /** Cambia el indicador "te veo / no te veo" solo cuando el estado se mantiene unos frames (sin parpadeo). */
  private actualizarIndicadorManos(hayManos: boolean) {
    this.framesSeguidosManos = hayManos ? Math.max(1, this.framesSeguidosManos + 1) : Math.min(-1, this.framesSeguidosManos - 1);
    const estable = Math.abs(this.framesSeguidosManos) >= 3;
    if (estable && this.camManoVisible !== hayManos) {
      this.ngZone.run(() => (this.camManoVisible = hayManos));
    }
  }

  private detenerCuentaRegresiva() {
    if (this.intervaloCuenta) {
      clearInterval(this.intervaloCuenta);
      this.intervaloCuenta = null;
    }
  }

  private grabar() {
    this.grabador.reiniciar();
    this.controlFrames.reiniciar();
    const inicio = performance.now();
    const duracion = 2800; // ~2,8 s: alcanza para la seña con algo de margen antes y después

    // Corre fuera de NgZone para evitar que requestAnimationFrame dispare Change Detection 60-120 veces/seg
    this.ngZone.runOutsideAngular(() => {
      const loop = () => {
        const video = this.videoRef?.nativeElement;
        const ahora = performance.now();

        if (video && this.camStage === 'recording' && video.videoWidth > 0 && this.controlFrames.esFrameNuevo(video, ahora)) {
          if (this.handLandmarker) {
            const marca = this.controlFrames.marcaDeTiempo(ahora);
            try {
              const results = this.handLandmarker.detectForVideo(video, marca);
              this.grabador.agregar(results, marca, video.videoWidth, video.videoHeight);
              this.actualizarIndicadorManos(!!results?.landmarks?.length);
            } catch (e) {
              console.warn('MediaPipe no pudo procesar el frame:', e);
            }
          }
        }

        if (this.camStage !== 'recording') return;
        if (ahora - inicio < duracion) {
          this.rafId = requestAnimationFrame(loop);
        } else {
          this.ngZone.run(() => {
            void this.terminarGrabacion();
          });
        }
      };

      this.rafId = requestAnimationFrame(loop);
    });
  }

  private async terminarGrabacion() {
    this.detenerCamara();

    const captura = this.grabador.captura();
    const resultado = await this.reconocedor.evaluar(this.senaCamara, captura);
    this.camScore = resultado.similitudPct;
    this.camPassed = resultado.aprobado;
    this.camFuente = resultado.fuente;
    this.camVerVideo = false;

    // Pistas concretas de qué cambiar (velocidad, manos, forma, encuadre…). Si algo falla al
    // armarlas, queda el mensaje general: nunca bloquea el resultado.
    this.camRetro = await this.reconocedor.explicar(this.senaCamara, captura, resultado).catch((e) => {
      console.warn('No se pudo armar la retroalimentación:', e);
      return null;
    });
    if (this.camRetro) {
      this.camMsg = this.camRetro.titulo;
    } else if (resultado.sinManos) {
      this.camMsg = 'No logramos ver bien tus manos. Ponte frente a la cámara con buena luz y vuelve a intentarlo.';
    } else if (resultado.fuente === 'deteccion') {
      this.camMsg = '¡Buena práctica de manos! (Seña en proceso de calibración)';
    } else if (this.camPassed) {
      this.camMsg = '¡Excelente! Seña reconocida.';
    } else {
      this.camMsg = 'El intento no coincidió del todo. Mira el video de nuevo y vuelve a intentarlo.';
    }

    this.camStage = 'result';

    try {
      await this.contenidoService.registrarIntento(this.userId, this.senaCamara.id, this.camPassed, this.camScore);
    } catch (e) {
      console.error('No se pudo registrar el intento de cámara:', e);
    }
    this.contenidoService.otorgarLogroPorCodigo(this.userId, 'practica_camara').catch(console.error);
  }

  /** Corta una cuenta regresiva o grabación en curso sin evaluarla. */
  private pausarCamara() {
    if (this.camStage === 'countdown' || this.camStage === 'recording') {
      this.detenerCamara();
      this.grabador.reiniciar();
      this.camStage = 'idle';
    }
  }

  private detenerCamara() {
    this.detenerCuentaRegresiva();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  reintentarCamara() {
    this.camStage = 'idle';
    this.camScore = 0;
    this.camVerVideo = false;
  }

  saltarCamara() {
    this.terminarLeccion(this.xpGanado);
  }

  confirmarCamara() {
    this.terminarLeccion(this.xpGanado + (this.camPassed ? 15 : 5));
  }

  private async terminarLeccion(xpFinal: number) {
    if (this.finalizando) return;
    this.finalizando = true;
    this.xpGanado = xpFinal;
    try {
      const resMarcado = await this.contenidoService.marcarSubnivelCompletado(this.userId, this.subnivel.id, xpFinal);
      const xpOtorgado = resMarcado?.xpOtorgado ?? xpFinal;
      const esRepaso = resMarcado?.esRepaso ?? false;
      this.xpGanado = xpOtorgado;
      this.esRepasoSubnivel = esRepaso;
      const [statsFinal, { nivelRecienCompletado }] = await Promise.all([
        this.contenidoService.actualizarStatsTrasLeccion(this.userId),
        this.contenidoService.avanzarNivelSiCorresponde(this.userId, this.nivel.id),
      ]);
      this.iconoApp.actualizar(statsFinal).catch(() => {});

      if (nivelRecienCompletado) {
        this.mensajeNivel = MENSAJES_NIVEL[Math.floor(Math.random() * MENSAJES_NIVEL.length)];
        this.hayNivelParaCelebrar = true;
      }

      // Si ya se había practicado hoy antes de entrar a esta lección, la
      // racha no cambió — no tiene sentido repetir la celebración por cada
      // lección adicional del mismo día, solo por la primera.
      if (!this.practicoAntesHoy) {
        this.racha = statsFinal.racha_actual ?? 0;
        this.congeladorGanadoHoy = (statsFinal.racha_congeladores ?? 0) > this.congeladoresAlEntrar;
        this.mensajeRacha = MENSAJES_RACHA[Math.floor(Math.random() * MENSAJES_RACHA.length)];
        const historial = await this.contenidoService.obtenerHistorialRacha(this.userId, 6);
        this.semanaCalendario = this.construirSemana(historial);
        this.hayRachaParaCelebrar = true;
      }
    } catch (e) {
      console.error('No se pudo guardar el progreso', e);
    }
    this.finalizando = false;
    this.fase = 'complete';
  }

  /** Últimos 7 días (6 + hoy) para la tira de calendario de la pantalla de
   * racha activada. Misma lógica que el calendario mensual del Perfil, pero
   * agregando la letra corta del día para mostrarla arriba de cada círculo. */
  private construirSemana(historial: RachaHistorialDia[]): DiaRachaVista[] {
    const DIAS_CORTOS = ['D', 'L', 'Ma', 'Mi', 'J', 'V', 'S']; // índice = Date.getDay()
    const mapa = new Map(historial.map(h => [h.fecha, h.estado]));
    const hoy = this.contenidoService.fechaHoy();
    const dias: DiaRachaVista[] = [];
    for (let i = 6; i >= 0; i--) {
      const fecha = this.contenidoService.sumarDias(hoy, -i);
      const esHoy = fecha === hoy;
      const estado = mapa.get(fecha) ?? (esHoy ? 'hoy' : 'sin-datos');
      const [anio, mes, dia] = fecha.split('-').map(Number);
      const diaSemana = new Date(anio, mes - 1, dia, 12).getDay();
      dias.push({ fecha, numero: dia, estado, esHoy, etiquetaDia: DIAS_CORTOS[diaSemana] });
    }
    return dias;
  }

  /** Botón "Continuar" de la pantalla de resultados: encadena las
   * celebraciones que apliquen antes de salir — primero nivel (si se
   * completó uno entero), después racha (si se activó hoy). */
  continuarLeccion() {
    if (this.hayNivelParaCelebrar) {
      this.fase = 'nivel';
    } else if (this.hayRachaParaCelebrar) {
      this.fase = 'racha';
    } else {
      this.salir();
    }
  }

  /** Botón "Continuar" de la pantalla de nivel completado. */
  continuarDesdeNivel() {
    if (this.hayRachaParaCelebrar) {
      this.fase = 'racha';
    } else {
      this.salir();
    }
  }

  // ---------- Salidas ----------
  salir() {
    this.detenerCamara();
    this.imageCacheService.liberarMemoriaRAM();
    this.router.navigate(['/home']);
  }
}
