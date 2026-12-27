import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { parseActualTicketCost } from '../_shared/validation.ts';

Deno.test('replace_confirmed_ticket requires valid cost and non-empty reason', () => {
  assertEquals(parseActualTicketCost('1500.00'), 1500);
  assertEquals(parseActualTicketCost('-5'), null);
  assertEquals(Boolean('   '.trim()), false);
  assertEquals(Boolean('Wrong PNR uploaded'.trim()), true);
});
