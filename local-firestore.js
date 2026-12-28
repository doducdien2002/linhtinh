// Minimal Firestore stand-in for running the server on a dev machine without
// Firebase credentials. It implements only the calls server.js makes
// (collection/doc/where/orderBy/limit/get/set/update/delete, runTransaction, batch) and
// keeps the data in a local JSON file. Never used in production.
const fs = require('fs');

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function matches(data, filters) {
  return filters.every(({ field, op, value }) => {
    const actual = data?.[field];
    if (op === '==') return actual === value;
    if (op === '!=') return actual !== value;
    if (op === '<') return actual < value;
    if (op === '<=') return actual <= value;
    if (op === '>') return actual > value;
    if (op === '>=') return actual >= value;
    if (op === 'in') return Array.isArray(value) && value.includes(actual);
    if (op === 'array-contains') return Array.isArray(actual) && actual.includes(value);
    throw new Error(`local-firestore: unsupported operator ${op}`);
  });
}

function createLocalFirestore(filePath) {
  let store = {};
  try {
    if (filePath && fs.existsSync(filePath)) store = JSON.parse(fs.readFileSync(filePath, 'utf8')) || {};
  } catch (error) {
    console.warn(`local-firestore: could not read ${filePath}: ${error.message}`);
  }

  let saveTimer = null;
  function persist() {
    if (!filePath || saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      fs.writeFile(filePath, JSON.stringify(store, null, 2), (error) => {
        if (error) console.warn(`local-firestore: could not write ${filePath}: ${error.message}`);
      });
    }, 200);
  }

  function snapshotOf(collectionName, id) {
    const data = store[collectionName]?.[id];
    return {
      id,
      exists: data !== undefined,
      data: () => clone(data),
      ref: docRef(collectionName, id),
    };
  }

  function writeDoc(collectionName, id, data, options = {}) {
    store[collectionName] = store[collectionName] || {};
    const current = store[collectionName][id];
    store[collectionName][id] = options.merge && current
      ? { ...current, ...clone(data) }
      : clone(data);
    persist();
  }

  function updateDoc(collectionName, id, data) {
    if (store[collectionName]?.[id] === undefined) {
      throw new Error(`local-firestore: no document to update: ${collectionName}/${id}`);
    }
    writeDoc(collectionName, id, data, { merge: true });
  }

  function deleteDoc(collectionName, id) {
    if (store[collectionName]) delete store[collectionName][id];
    persist();
  }

  function docRef(collectionName, id) {
    return {
      id,
      path: `${collectionName}/${id}`,
      async get() { return snapshotOf(collectionName, id); },
      async set(data, options) { writeDoc(collectionName, id, data, options); },
      async update(data) { updateDoc(collectionName, id, data); },
      async delete() { deleteDoc(collectionName, id); },
    };
  }

  function query(collectionName, filters, order = null, max = Infinity) {
    return {
      where(field, op, value) {
        return query(collectionName, [...filters, { field, op, value }], order, max);
      },
      orderBy(field, direction = 'asc') {
        return query(collectionName, filters, { field, sign: direction === 'desc' ? -1 : 1 }, max);
      },
      limit(count) {
        return query(collectionName, filters, order, count);
      },
      async get() {
        const docs = Object.keys(store[collectionName] || {})
          .filter((id) => matches(store[collectionName][id], filters))
          .sort((a, b) => {
            if (!order) return 0;
            const [left, right] = [store[collectionName][a][order.field], store[collectionName][b][order.field]];
            return left === right ? 0 : (left > right ? 1 : -1) * order.sign;
          })
          .slice(0, max)
          .map((id) => snapshotOf(collectionName, id));
        return { docs, empty: docs.length === 0, size: docs.length };
      },
    };
  }

  function collection(collectionName) {
    return {
      ...query(collectionName, []),
      doc(id) {
        return docRef(collectionName, id || `auto_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
      },
    };
  }

  function writer() {
    const ops = [];
    return {
      ops,
      set(ref, data, options) { ops.push(() => ref.set(data, options)); return this; },
      update(ref, data) { ops.push(() => ref.update(data)); return this; },
      delete(ref) { ops.push(() => ref.delete()); return this; },
      async flush() { for (const op of ops) await op(); },
    };
  }

  return {
    local: true,
    collection,
    batch() {
      const batch = writer();
      batch.commit = () => batch.flush();
      return batch;
    },
    async runTransaction(fn) {
      const transaction = writer();
      transaction.get = (refOrQuery) => refOrQuery.get();
      const result = await fn(transaction);
      await transaction.flush();
      return result;
    },
  };
}

module.exports = { createLocalFirestore };
