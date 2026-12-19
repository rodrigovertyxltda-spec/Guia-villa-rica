// Regrava os arquivos de exemplos/ com a saída do motor de hoje (os testes conferem que batem).
// Uso: node ferramentas/gerar-exemplos.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { estimador } from '../src/estimar-node.js';
import { calcularCobertura } from '../src/motor.js';

const arq = (nome) => new URL(`../exemplos/${nome}.json`, import.meta.url);
const gravar = (nome, obj) => writeFileSync(arq(nome), JSON.stringify(obj, null, 1) + '\n');

gravar('estimativa-casa-go-55m2', estimador.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 55 }, respostas: {} }));
gravar('formulario-casa', estimador.formulario('casa', {}));
gravar('avulso-tomada-go', estimador.estimarAvulso({ servico: 'tomada', uf: 'GO', q: 4 }));
// cobertura e galpão em aço: as mesmas entradas que já estão em cada exemplo
for (const nome of ['galpao-30x100', 'cobertura-policarbonato-5x8', 'quadra-20x32']) {
  const { sistema, telha, pilares, uso, alturaPilar, V0, largura, comprimento } = JSON.parse(readFileSync(arq(nome), 'utf8')).entrada;
  gravar(nome, calcularCobertura({ sistema, telha, pilares, uso, alturaPilar, V0, largura, comprimento }));
}
console.log('exemplos/ regravados com a saída de hoje.');
