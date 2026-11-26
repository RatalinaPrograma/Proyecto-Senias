import { calcularAnimoZorro, iconoNotificacionZorro, imagenZorro, planAnimoZorro, DatosAnimoZorro } from './animo-zorro';
import { statsDePrueba } from '../../testing/supabase-mock';
import { UserStats } from '../data/db-types';

describe('calcularAnimoZorro', () => {
  const HOY = '2026-09-08';
  const AYER = '2026-09-07';
  const TARDE = new Date(2026, 8, 8, 15, 0, 0);

  function datos(stats: Partial<UserStats>, extra: Partial<DatosAnimoZorro> = {}): DatosAnimoZorro {
    return { stats: statsDePrueba(stats), hoy: HOY, ayer: AYER, ahora: TARDE, minutosParaProximaVida: 0, ...extra };
  }

  it('está feliz si ya practicaste hoy (y celebra la racha)', () => {
    const animo = calcularAnimoZorro(datos({ racha_actual: 5, ultima_fecha_practica: HOY }));
    expect(animo.estado).toBe('feliz');
    expect(animo.mensaje).toContain('5 días');
    expect(animo.imagen).toBe('assets/img/zorro/feliz.webp');
  });

  it('con 1 día de racha invita a volver mañana', () => {
    const animo = calcularAnimoZorro(datos({ racha_actual: 1, ultima_fecha_practica: HOY }));
    expect(animo.estado).toBe('feliz');
    expect(animo.mensaje).toContain('mañana');
  });

  it('da la bienvenida (feliz) a quien nunca ha practicado', () => {
    const animo = calcularAnimoZorro(datos({ racha_actual: 0, ultima_fecha_practica: null }));
    expect(animo.estado).toBe('feliz');
    expect(animo.mensaje).toContain('primera lección');
  });

  it('está serio si la racha sigue viva pero hoy todavía no practicas', () => {
    const animo = calcularAnimoZorro(datos({ racha_actual: 3, ultima_fecha_practica: AYER }));
    expect(animo.estado).toBe('serio');
    expect(animo.mensaje).toContain('3 días');
  });

  it('se enoja desde las 21:00 si la racha se puede perder esta noche', () => {
    const animo = calcularAnimoZorro(datos(
      { racha_actual: 7, ultima_fecha_practica: AYER },
      { ahora: new Date(2026, 8, 8, 22, 0, 0) }
    ));
    expect(animo.estado).toBe('enojado');
    expect(animo.mensaje).toContain('2 horas');
    expect(animo.mensaje).toContain('7 días');
  });

  it('a las 20:59 todavía está serio, no enojado', () => {
    const animo = calcularAnimoZorro(datos(
      { racha_actual: 7, ultima_fecha_practica: AYER },
      { ahora: new Date(2026, 8, 8, 20, 59, 0) }
    ));
    expect(animo.estado).toBe('serio');
  });

  it('cuenta los minutos cuando queda menos de una hora', () => {
    const animo = calcularAnimoZorro(datos(
      { racha_actual: 2, ultima_fecha_practica: AYER },
      { ahora: new Date(2026, 8, 8, 23, 20, 0) }
    ));
    expect(animo.mensaje).toContain('40 minutos');
  });

  it('está triste si se cortó la racha', () => {
    const animo = calcularAnimoZorro(datos({ racha_actual: 0, ultima_fecha_practica: '2026-09-01' }));
    expect(animo.estado).toBe('triste');
  });

  it('está congelado si un congelador cubrió los días sin practicar', () => {
    const animo = calcularAnimoZorro(datos({ racha_actual: 10, ultima_fecha_practica: '2026-09-06' }));
    expect(animo.estado).toBe('congelado');
  });

  it('está cansado si se quedó sin vidas, y dice cuándo llega la próxima', () => {
    const animo = calcularAnimoZorro(datos(
      { racha_actual: 4, ultima_fecha_practica: AYER, vidas: 0 },
      { minutosParaProximaVida: 125 }
    ));
    expect(animo.estado).toBe('cansado');
    expect(animo.mensaje).toContain('2 horas');
  });

  it('si ya practicaste hoy sigue feliz aunque te hayas quedado sin vidas', () => {
    const animo = calcularAnimoZorro(datos({ racha_actual: 4, ultima_fecha_practica: HOY, vidas: 0 }));
    expect(animo.estado).toBe('feliz');
  });

  it('usa una cara existente para los estados que aún no tienen imagen propia', () => {
    expect(imagenZorro('enojado')).toBe('assets/img/zorro/serio.webp');
    expect(imagenZorro('cansado')).toBe('assets/img/zorro/triste.webp');
    expect(iconoNotificacionZorro('congelado')).toBe('zorro_congelado');
  });
});

describe('planAnimoZorro (ícono de la app)', () => {
  const AHORA = new Date(2026, 8, 8, 15, 0, 0); // martes 8 de septiembre, 15:00

  function caras(plan: { cara: string }[]): string[] {
    return plan.map(t => t.cara);
  }

  it('si ya practicaste: feliz hoy, serio mañana y triste pasado mañana (sin congeladores)', () => {
    const plan = planAnimoZorro({
      stats: statsDePrueba({ racha_actual: 5, ultima_fecha_practica: '2026-09-08', racha_congeladores: 0 }),
      ahora: AHORA,
      minutosParaProximaVida: 0,
    });
    expect(caras(plan)).toEqual(['feliz', 'serio', 'triste']);
    expect(plan[0].desde).toBe(AHORA.getTime());
    expect(new Date(plan[1].desde).getDate()).toBe(9); // mañana, recién pasada la medianoche
    expect(new Date(plan[2].desde).getDate()).toBe(10);
  });

  it('con 2 congeladores, en vez de triste se pone congelado (aguanta los 3 días del plan)', () => {
    const plan = planAnimoZorro({
      stats: statsDePrueba({ racha_actual: 5, ultima_fecha_practica: '2026-09-08', racha_congeladores: 2 }),
      ahora: AHORA,
      minutosParaProximaVida: 0,
    });
    expect(caras(plan)).toEqual(['feliz', 'serio', 'congelado']);
  });

  it('los momentos van en orden y sin caras repetidas seguidas', () => {
    const plan = planAnimoZorro({
      stats: statsDePrueba({ racha_actual: 2, ultima_fecha_practica: '2026-09-07' }),
      ahora: AHORA,
      minutosParaProximaVida: 0,
    });
    for (let i = 1; i < plan.length; i++) {
      expect(plan[i].desde).toBeGreaterThan(plan[i - 1].desde);
      expect(plan[i].cara).not.toBe(plan[i - 1].cara);
    }
  });

  it('marca el enojo de las 21:00 (aunque por ahora use la cara seria)', () => {
    const plan = planAnimoZorro({
      stats: statsDePrueba({ racha_actual: 2, ultima_fecha_practica: '2026-09-07' }),
      ahora: new Date(2026, 8, 8, 21, 30, 0),
      minutosParaProximaVida: 0,
    });
    expect(plan[0].estado).toBe('enojado');
  });

  it('sin vidas: cansado hasta que se recupera una vida', () => {
    const plan = planAnimoZorro({
      stats: statsDePrueba({ racha_actual: 3, ultima_fecha_practica: '2026-09-07', vidas: 0 }),
      ahora: AHORA,
      minutosParaProximaVida: 30,
    });
    expect(plan[0].estado).toBe('cansado');
    expect(plan[1].estado).toBe('serio');
    expect(plan[1].desde).toBe(AHORA.getTime() + 30 * 60000);
  });

  it('un usuario nuevo queda feliz', () => {
    const plan = planAnimoZorro({ stats: statsDePrueba(), ahora: AHORA, minutosParaProximaVida: 0 });
    expect(caras(plan)).toEqual(['feliz']);
  });
});
