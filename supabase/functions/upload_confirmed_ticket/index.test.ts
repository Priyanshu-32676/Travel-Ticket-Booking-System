import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { parseActualTicketCost } from '../_shared/validation.ts';

Deno.test('parseActualTicketCost validates exact decimals and rejects invalid/negative/NaN', () => {
  assertEquals(parseActualTicketCost('1250.50'), 1250.5);
  assertEquals(parseActualTicketCost('0'), 0);
  assertEquals(parseActualTicketCost('-10'), null);
  assertEquals(parseActualTicketCost('10.123'), null);
  assertEquals(parseActualTicketCost('NaN'), null);
  assertEquals(parseActualTicketCost('Infinity'), null);
  assertEquals(parseActualTicketCost(''), null);
});
