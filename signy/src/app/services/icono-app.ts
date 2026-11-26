import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { UserStats } from '../data/db-types';
import { planAnimoZorro } from '../shared/animo-zorro';
import { ContenidoService } from './contenido';
import { IconoZorroAdapter } from './capacitor-plugins';

/**
 * Ícono de la app que cambia con el ánimo del Zorrito Signy, como el búho de
 * Duolingo: feliz si ya practicaste, serio si todavía no, enojado desde las 21:00,
 * triste si se cortó la racha...
 *
 * Le manda a Android el plan de caras de los próximos días (planAnimoZorro), así
 * el ícono sigue cambiando aunque no abras la app. Android aplica cada cambio
 * cuando la app no está en pantalla (ver IconoZorro.java). Solo existe en Android.
 */
@Injectable({ providedIn: 'root' })
export class IconoAppService {
  constructor(
    private contenidoService: ContenidoService,
    private iconoZorro: IconoZorroAdapter
  ) {}

  private disponible(): boolean {
    return Capacitor.getPlatform() === 'android';
  }

  /** Recalcula el plan con las stats recién cargadas (Home, fin de una lección). */
  async actualizar(stats: UserStats): Promise<void> {
    if (!this.disponible()) return;
    const plan = planAnimoZorro({
      stats,
      ahora: new Date(),
      minutosParaProximaVida: this.contenidoService.minutosParaProximaVida(stats),
    });
    await this.iconoZorro.programar(plan.map(t => ({ desde: t.desde, icono: t.cara })));
  }

  /** Vuelve al zorrito feliz (al cerrar sesión). */
  async restablecer(): Promise<void> {
    if (!this.disponible()) return;
    await this.iconoZorro.programar([{ desde: 0, icono: 'feliz' }]);
  }
}
