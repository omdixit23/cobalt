// Every library file adds its modules to Cobalt. Each exports `install(kit)`.
import { install as numbers } from './numbers.js';
import { install as data } from './data.js';
import { install as formats } from './formats.js';
import { install as fun } from './fun.js';

export const LIBRARIES = [numbers, data, formats, fun];
