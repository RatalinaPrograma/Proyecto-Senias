import { TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { IconoAppService } from './icono-app';
import { ContenidoService } from './contenido';
import { IconoZorroAdapter } from './capacitor-plugins';
import { statsDePrueba } from '../../testing/supabase-mock';

describe('IconoAppService', () => {
  let service: IconoAppService;
  let adapterSpy: jasmine.SpyObj<IconoZorroAdapter>;
  let contenidoSpy: jasmine.SpyObj<ContenidoService>;

  beforeEach(() => {
    adapterSpy = jasmine.createSpyObj('IconoZorroAdapter', ['programar']);
    adapterSpy.programar.and.resolveTo();
    contenidoSpy = jasmine.createSpyObj('ContenidoService', ['minutosParaProximaVida']);
    contenidoSpy.minutosParaProximaVida.and.returnValue(0);
    TestBed.configureTestingModule({
      providers: [
        { provide: IconoZorroAdapter, useValue: adapterSpy },
        { provide: ContenidoService, useValue: contenidoSpy },
      ],
    });
    service = TestBed.inject(IconoAppService);
  });

  it('no hace nada fuera de Android', async () => {
    spyOn(Capacitor, 'getPlatform').and.returnValue('web');
    await service.actualizar(statsDePrueba());
    await service.restablecer();
    expect(adapterSpy.programar).not.toHaveBeenCalled();
  });

  it('en Android manda el plan de caras empezando por la de ahora', async () => {
    spyOn(Capacitor, 'getPlatform').and.returnValue('android');
    const hoy = new Date();
    const fecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;

    await service.actualizar(statsDePrueba({ racha_actual: 4, ultima_fecha_practica: fecha }));

    const [plan] = adapterSpy.programar.calls.mostRecent().args;
    expect(plan[0].icono).toBe('feliz'); // ya practicó hoy
    expect(plan.length).toBeGreaterThan(1); // y mañana cambia
  });

  it('al cerrar sesión vuelve al zorrito feliz', async () => {
    spyOn(Capacitor, 'getPlatform').and.returnValue('android');
    await service.restablecer();
    expect(adapterSpy.programar).toHaveBeenCalledWith([{ desde: 0, icono: 'feliz' }]);
  });
});
