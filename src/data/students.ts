import type { PromoCode, Student } from '../types';

export const PROMO_CODES: PromoCode[] = [
  '21',
  '22-2',
  '23-1',
  '23-2',
  '24-1',
  '24-2',
  '25-1',
  '25-2',
  '26-1',
  '26-2',
  'CEIIS',
];

export const TICKET_PRICE = 3.0; // S/. 3.00 por rifa
export const TARGET_PER_PROMO = 150; // Meta referencial de 150 rifas por código
export const TOTAL_EXPECTED_TICKETS = 2000; // Estimado general de venta (~2,000 rifas)

// Padrón gestionado exclusivamente en Supabase mediante RPCs seguras (sin datos personales en el repositorio)
export const INITIAL_STUDENTS: Student[] = [];
