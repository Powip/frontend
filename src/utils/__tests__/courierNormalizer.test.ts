import {
  normalizeCourier,
  isShalomCourier,
  isAliclikCourier,
  isEvaCourier,
  isOlvaCourier,
  admiteLinkRepartidor,
} from '../courierNormalizer';

describe('normalizeCourier', () => {
  it('normaliza "aliclik" a "Aliclik"', () => {
    expect(normalizeCourier('aliclik')).toBe('Aliclik');
  });

  it('normaliza "ALICLIK" a "Aliclik" (case-insensitive)', () => {
    expect(normalizeCourier('ALICLIK')).toBe('Aliclik');
  });

  it('normaliza "shalom" a "Shalom"', () => {
    expect(normalizeCourier('shalom')).toBe('Shalom');
  });

  it('normaliza "motorizado propio" a "Motorizado Propio"', () => {
    expect(normalizeCourier('motorizado propio')).toBe('Motorizado Propio');
  });

  it('devuelve null si el courier es undefined', () => {
    expect(normalizeCourier(undefined)).toBeNull();
  });

  it('devuelve null si el courier es null', () => {
    expect(normalizeCourier(null)).toBeNull();
  });

  it('devuelve null si el courier es string vacío', () => {
    expect(normalizeCourier('')).toBeNull();
  });

  it.each(['Olva', 'OLVA', 'OLVA CURRIER'])(
    'no reescribe %p: es el nombre que la empresa le puso a su courier',
    (input) => {
      expect(normalizeCourier(input)).toBe(input);
    },
  );

  it('devuelve el valor original si no tiene mapeo definido', () => {
    expect(normalizeCourier('OtraCourier')).toBe('OtraCourier');
  });
});

describe('isAliclikCourier', () => {
  it('devuelve true para "aliclik" en minúsculas', () => {
    expect(isAliclikCourier('aliclik')).toBe(true);
  });

  it('devuelve true para "ALICLIK" en mayúsculas', () => {
    expect(isAliclikCourier('ALICLIK')).toBe(true);
  });

  it('devuelve true para "Aliclik" con mayúscula inicial', () => {
    expect(isAliclikCourier('Aliclik')).toBe(true);
  });

  it('devuelve false para "Shalom"', () => {
    expect(isAliclikCourier('Shalom')).toBe(false);
  });

  it('devuelve false para undefined', () => {
    expect(isAliclikCourier(undefined)).toBe(false);
  });

  it('devuelve false para null', () => {
    expect(isAliclikCourier(null)).toBe(false);
  });

  it('devuelve false para string vacío', () => {
    expect(isAliclikCourier('')).toBe(false);
  });

  // El nombre del courier es texto libre: AMA lo creó como "Aliclick" (con "ck") y por eso
  // nunca le apareció el botón "Enviar a Aliclik". Cualquier grafía razonable debe contar.
  it.each([
    'Aliclick',
    'ALICLICK',
    'aliclick',
    'Aliclick ',
    '  aliclik  ',
    'Ali Click',
    'Ali-Click',
    'Ali clik',
    'Aliclik Courier',
    'Aliclick Express',
  ])('devuelve true para la grafía %p', (input) => {
    expect(isAliclikCourier(input)).toBe(true);
  });

  // Nombres que empiezan parecido o contienen "click" pero NO son Aliclik
  // (ALIDRIVER es un courier real de otra empresa).
  it.each([
    'ALIDRIVER',
    'Alicorp',
    'Alibaba Express',
    'Click',
    'Quick Click',
    'Aliclikero',
    'Olva Courier',
  ])('devuelve false para %p', (input) => {
    expect(isAliclikCourier(input)).toBe(false);
  });
});

describe('isShalomCourier', () => {
  it('devuelve true para "shalom" en minúsculas', () => {
    expect(isShalomCourier('shalom')).toBe(true);
  });

  it('devuelve true para "SHALOM" en mayúsculas', () => {
    expect(isShalomCourier('SHALOM')).toBe(true);
  });

  it('devuelve false para "aliclik"', () => {
    expect(isShalomCourier('aliclik')).toBe(false);
  });

  it('devuelve false para undefined', () => {
    expect(isShalomCourier(undefined)).toBe(false);
  });

  it('devuelve false para null', () => {
    expect(isShalomCourier(null)).toBe(false);
  });
});

describe('isEvaCourier', () => {
  // Las 7 grafías reales de la tabla couriers.couriers + variantes de caso y
  // espacios. El botón "Enviar a EVA" se muestra si y sólo si esto da true.
  it.each([
    'eva',
    'EVA',
    'Eva',
    'eva courier',
    'EVA COURIER',
    'Eva Courier',
    'EVA COURRIER',
    'Eva Currier',
    'EVA COURIER ',
    '  eva  ',
  ])('devuelve true para %p', (input) => {
    expect(isEvaCourier(input)).toBe(true);
  });

  // Nombres genéricos o que sólo contienen "eva" como subcadena → false.
  it.each([
    'Shalom',
    'Olva Courier',
    'Nicolás',
    'nueva agencia',
    'Evaristo',
    '',
  ])('devuelve false para %p', (input) => {
    expect(isEvaCourier(input)).toBe(false);
  });

  it('devuelve false para undefined', () => {
    expect(isEvaCourier(undefined)).toBe(false);
  });

  it('devuelve false para null', () => {
    expect(isEvaCourier(null)).toBe(false);
  });
});

describe('isOlvaCourier', () => {
  // El nombre es texto libre: estas son las grafías que hay en producción (30-11-2026).
  it.each([
    'Olva Courier',
    'OLVA',
    'Olva',
    'OLVA COURIER',
    'Olva ',
    'OLVA CURRIER',
    'OLVA CURIER ',
    'olva',
    'Olva Currier',
    'OLVA COURIER S.A.C',
    'OLVA_COURIER',
  ])('reconoce la grafía de producción %p', (input) => {
    expect(isOlvaCourier(input)).toBe(true);
  });

  it.each([
    'olva courier',
    '   OLVA courier  ',
    '  olva CouRIer  ',
    'OlvaCourier',
    'OLVACURRIER',
    'Olva-Courier',
    'Olva/Provincia',
    'Olva (agencia)',
    'Olva 2',
    'Olva2',
    'Courier Olva',
    'Envíos Olva',
    'Ólva',
    'Olva Express',
    'Olba Courier',
    'Holva',
  ])('reconoce %p aunque esté escrito distinto', (input) => {
    expect(isOlvaCourier(input)).toBe(true);
  });

  it.each([
    'Shalom',
    'Aliclik',
    'Courier',
    'Olvera Express',
    'Olvaldo',
    'Solva',
    'Oliva',
    'Carlos Oliva',
    'Resolva Courier',
    '',
    '   ',
    null,
    undefined,
  ])('no toma %p por Olva', (input) => {
    expect(isOlvaCourier(input)).toBe(false);
  });
});

describe('admiteLinkRepartidor (FEAT-43 C1)', () => {
  it.each(['Motorizado Propio', 'InDriver', 'Juan Pérez', 'Mercurio Express', 'Flores Juan', '', null, undefined])('sí: %p', (input) => {
    expect(admiteLinkRepartidor(input)).toBe(true);
  });
  it.each(['Shalom', 'SHALOM ', 'Shalom Courier', 'OLVA CURRIER', 'Aliclick', 'EVA Courier', 'MER Courier', 'Dinsides', 'Marvisur', 'flores courier', 'Transportes Flores', 'Agencia Shalom', 'Marvisur Cargo'])(
    'no: %p',
    (input) => {
      expect(admiteLinkRepartidor(input)).toBe(false);
    },
  );
});
