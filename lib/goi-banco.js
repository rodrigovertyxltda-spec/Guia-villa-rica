// Esquema do banco do app (IndexedDB "goi-app"): documentos e arquivos da pessoa.
// Só js/dados.js usa. Fica em um arquivo à parte, sem módulos, para o formato do banco ter um lugar só.
// (A cópia dos arquivos do app para uso sem internet fica em outro banco, que é só do sw.js.)
(function (g) {
  'use strict';

  var NOME = 'goi-app';
  var VERSAO = 1;

  function preparar(db, versaoAntiga) {
    if (versaoAntiga < 1) {
      // Documentos: { k: 'colecao/id', c: colecao, o: obra ou '', p: 1 se falta enviar, d: documento }
      var docs = db.createObjectStore('docs', { keyPath: 'k' });
      docs.createIndex('porColecao', 'c');
      docs.createIndex('porObra', ['c', 'o']);
      docs.createIndex('porPend', 'p');
      // Arquivos (fotos, notas, projetos, comprovantes): { id, blob, tipo, tamanho, nome, criadoEm }
      db.createObjectStore('blobs', { keyPath: 'id' });
    }
  }

  function abrir() {
    return new Promise(function (resolver, rejeitar) {
      var pedido;
      try {
        pedido = g.indexedDB.open(NOME, VERSAO);
      } catch (erro) {
        rejeitar(erro);
        return;
      }
      pedido.onupgradeneeded = function (evento) {
        preparar(pedido.result, evento.oldVersion || 0);
      };
      pedido.onsuccess = function () {
        var db = pedido.result;
        // Se outra aba precisar trocar a versão, solta a conexão.
        db.onversionchange = function () {
          db.close();
        };
        resolver(db);
      };
      pedido.onerror = function () {
        rejeitar(pedido.error || new Error('banco indisponível'));
      };
      pedido.onblocked = function () {
        rejeitar(new Error('banco ocupado por outra aba'));
      };
    });
  }

  g.GOI_BANCO = { nome: NOME, versao: VERSAO, abrir: abrir };
})(self);
