import { describe, expect, it } from 'vitest';
import { findResumeMonths, parseResumeMonth } from '../index.js';

describe('parseResumeMonth', () => {
  it.each([
    ['2023', { year: 2023, month: null }],
    ['Mar 2023', { year: 2023, month: 3 }],
    ['março de 2023', { year: 2023, month: 3 }],
    ['Setembro/2021', { year: 2021, month: 9 }],
    ['03/2023', { year: 2023, month: 3 }],
    ['15/11/2020', { year: 2020, month: 11 }],
    ['2023-07', { year: 2023, month: 7 }],
    ['Dec 2019', { year: 2019, month: 12 }],
    ['mar/23', { year: 2023, month: 3 }],
    ["Out '98", { year: 1998, month: 10 }],
    ['03/21', { year: 2021, month: 3 }],
    ['15/11/20', { year: 2020, month: 11 }],
    ['March 12, 2019', { year: 2019, month: 3 }],
    ['45/98', null],
    ['10-12', null],
    ['time de 12', null],
    ['Atual', null],
    ['', null]
  ])('reads %j', (text, expected) => {
    expect(parseResumeMonth(text)).toEqual(expected);
  });
});

describe('findResumeMonths', () => {
  it.each([
    ['Março de 2021 – o momento', [[2021, 3]]],
    [
      'jan/19 a dez. 2020',
      [
        [2019, 1],
        [2020, 12]
      ]
    ],
    [
      '2018-2020',
      [
        [2018, null],
        [2020, null]
      ]
    ],
    [
      '01/2019 - 2020-07',
      [
        [2019, 1],
        [2020, 7]
      ]
    ],
    ['Reduziu 40% em 12 dias, de 25/50 para 3.500', []],
    ['set 12 clientes, mar 10%', []],
    ['Issued March 12, 2019', [[2019, 3]]],
    [
      'Mar. 5th, 2019 - 12 April 2020',
      [
        [2019, 3],
        [2020, 4]
      ]
    ],
    ['March 12th was the launch', []],
    ['Turmas de 10-12 alunos, nota 9.25', []],
    [
      'De 15-11-20 a 03/21',
      [
        [2020, 11],
        [2021, 3]
      ]
    ]
  ])('reads the dates of %j', (text, expected) => {
    expect(findResumeMonths(text).map(({ year, month }) => [year, month])).toEqual(expected);
  });
});
