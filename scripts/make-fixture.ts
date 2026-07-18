// scripts/make-fixture.ts
import { writeFileSync } from 'node:fs';
import * as XLSX from 'xlsx';

const H = (over: Record<string, unknown>) => ({
'Data emiterii': new Date(Date.UTC(2026, 6, 1)),
'Tip polita': 'RCA', 'Subtip polita': 'Asigurari de raspundere civila auto',
'Serie': '', 'SAS/Suc': 'GROUPAMA ASIGURARI SA/BUCURESTI',
'Nr.Inmatriculare': '', 'Serie Sasiu': '', 'Agent': 'AGENTIA DEMO SRL 12345 - AG01',
'Asigurat': '', 'Telefon': '', 'Telefon fix': '', 'Email': '',
'Utilizator': '', 'Valabilitate': '', ...over,
});
const V = (s: string, e: string) => `${s}-${e}`;

const rows = [
// 1–3 sub-broker phone on 3 clients
H({ Serie: 'S-SB-1', Asigurat: 'CLIENT UNU', Telefon: '0745 644633', 'Nr.Inmatriculare': 'AG01AAA', 'Serie Sasiu': 'VINSB000000000001', Valabilitate: V('01/09/2026', '31/08/2027') }),
H({ Serie: 'S-SB-2', Asigurat: 'CLIENT DOI', Telefon: '0745 644633', 'Nr.Inmatriculare': 'AG02BBB', 'Serie Sasiu': 'VINSB000000000002', Valabilitate: V('05/09/2026', '04/09/2027') }),
H({ Serie: 'S-SB-3', Asigurat: 'CLIENT TREI', Telefon: '0745 644633', 'Nr.Inmatriculare': 'AG03CCC', 'Serie Sasiu': 'VINSB000000000003', Valabilitate: V('10/09/2026', '09/09/2027') }),
// 4–5 family shared phone
H({ Serie: 'S-FAM-1', Asigurat: 'RUSU ELENA', Telefon: '0744 555666', 'Nr.Inmatriculare': 'AG10FAM', 'Serie Sasiu': 'VINFAM00000000001', Valabilitate: V('06/09/2026', '05/09/2027') }),
H({ Serie: 'S-FAM-2', Asigurat: 'RUSU AURICA', Telefon: '0744 555666', 'Nr.Inmatriculare': 'AG11FAM', 'Serie Sasiu': 'VINFAM00000000002', Valabilitate: V('08/09/2026', '07/09/2027') }),
// 6–7 ILINESCU intra-batch renewal (same VIN, +6 days)
H({ Serie: 'S-ILI-1', Asigurat: 'ILINESCU ION', Telefon: '0755 111222', 'Serie Sasiu': 'VINILI00000000001', Valabilitate: V('03/10/2025', '02/10/2026') }),
H({ Serie: 'S-ILI-2', Asigurat: 'ILINESCU ION', Telefon: '0755 111222', 'Serie Sasiu': 'VINILI00000000001', Valabilitate: V('09/10/2025', '08/10/2026') }),
// 8–9 BOCIU two-car trap (different VINs, expiries 1 day apart)
H({ Serie: 'S-BOCIU-1', Asigurat: 'BOCIU IOANA', Telefon: '0766 333444', 'Serie Sasiu': 'VINBOC00000000001', Valabilitate: V('31/03/2026', '30/03/2027') }),
H({ Serie: 'S-BOCIU-2', Asigurat: 'BOCIU IOANA', Telefon: '0766 333444', 'Serie Sasiu': 'VINBOC00000000002', Valabilitate: V('01/04/2026', '31/03/2027') }),
// 10–11 MIHALY duplicate (same client+type+validity, different Serie)
H({ Serie: 'S-MIH-1', 'Tip polita': 'INCENDIU', 'Subtip polita': 'Locuinte', Asigurat: 'MIHALY FLORINA', Telefon: '0777 888999', Valabilitate: V('29/11/2026', '28/11/2027') }),
H({ Serie: 'S-MIH-2', 'Tip polita': 'INCENDIU', 'Subtip polita': 'Locuinte', Asigurat: 'MIHALY FLORINA', Telefon: '0777 888999', Valabilitate: V('29/11/2026', '28/11/2027') }),
// 12 one-month policy
H({ Serie: 'S-SHORT', Asigurat: 'SCURT VASILE', Telefon: '0788 000111', 'Serie Sasiu': 'VINSRT00000000001', Valabilitate: V('02/08/2026', '01/09/2026') }),
// 13 missing plate, VIN present
H({ Serie: 'S-NOPLATE', Asigurat: 'FARA PLACUTA', Telefon: '0799 222333', 'Serie Sasiu': 'VINNPL00000000001', Valabilitate: V('01/10/2026', '30/09/2027') }),
// 14 no VIN, no plate (INCENDIU)
H({ Serie: 'S-NOVEH', 'Tip polita': 'INCENDIU', 'Subtip polita': 'Locuinte', Asigurat: 'FARA VEHICUL', Telefon: '0733 444555', Valabilitate: V('01/11/2026', '31/10/2027') }),
// 15 missing phone
H({ Serie: 'S-NOPHONE', Asigurat: 'FARA TELEFON', 'Nr.Inmatriculare': 'AG20NOP', 'Serie Sasiu': 'VINNOF00000000001', Valabilitate: V('15/10/2026', '14/10/2027') }),
// 16 junk phone
H({ Serie: 'S-JUNK', Asigurat: 'TELEFON GRESIT', Telefon: '777', 'Nr.Inmatriculare': 'AG21JNK', 'Serie Sasiu': 'VINJNK00000000001', Valabilitate: V('20/10/2026', '19/10/2027') }),
// 17 multi-value phone
H({ Serie: 'S-MULTI', Asigurat: 'DOUA NUMERE', Telefon: '0726 154346/074490359', 'Nr.Inmatriculare': 'AG22MLT', 'Serie Sasiu': 'VINMLT00000000001', Valabilitate: V('25/10/2026', '24/10/2027') }),
// 18 company
H({ Serie: 'S-SRL', Asigurat: 'M.V.O. TRANS SRL', Telefon: '0722 666777', 'Nr.Inmatriculare': 'AG23MVO', 'Serie Sasiu': 'VINMVO00000000001', Valabilitate: V('01/12/2026', '30/11/2027') }),
// 19–20 cedilla vs comma-below (different people, different phones)
H({ Serie: 'S-CED', Asigurat: 'IONIŢĂ ŞERBAN', Telefon: '0711 111111', 'Nr.Inmatriculare': 'AG24CED', 'Serie Sasiu': 'VINCED00000000001', Valabilitate: V('05/12/2026', '04/12/2027') }),
H({ Serie: 'S-COM', Asigurat: 'IONIȚĂ ȘERBAN', Telefon: '0712 222333', 'Nr.Inmatriculare': 'AG25COM', 'Serie Sasiu': 'VINCOM00000000001', Valabilitate: V('06/12/2026', '05/12/2027') }),
// 21–30 plain valid rows
...Array.from({ length: 10 }, (_, i) =>
  H({ Serie: `S-OK-${i + 1}`, Asigurat: `CLIENT NORMAL ${i + 1}`, Telefon: `074400${String(1000 + i).slice(1)}`,
      'Nr.Inmatriculare': `AG3${i}OK`, 'Serie Sasiu': `VINOK0000000000${String(10 + i)}`,
      Valabilitate: V(`0${(i % 8) + 1}/01/2027`, `0${(i % 8) + 1}/01/2028`.replace('01/2028', '01/2028')) })),
];

const ws = XLSX.utils.json_to_sheet(rows);
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, 'polite_expirate_demo');
XLSX.writeFile(wb, 'tests/fixtures/raport-30rows.xls', { bookType: 'xls' });
console.log('fixture written: tests/fixtures/raport-30rows.xls,', rows.length, 'rows');
