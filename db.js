const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, 'data');
const dataFile = path.join(dataDir, 'expeditions.json');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

if (!fs.existsSync(dataFile)) {
  fs.writeFileSync(dataFile, JSON.stringify({ expeditions: [] }, null, 2));
}

function readData() {
  try {
    const raw = fs.readFileSync(dataFile, 'utf8');
    const data = JSON.parse(raw);

    if (!Array.isArray(data.expeditions)) {
      data.expeditions = [];
    }

    return data;
  } catch (err) {
    console.warn('Could not read data file. Resetting expeditions.json:', err.message);
    return { expeditions: [] };
  }
}

function writeData(data) {
  fs.writeFileSync(dataFile, JSON.stringify(data, null, 2));
}

module.exports = {
  get(id) {
    const data = readData();
    return data.expeditions.find(exp => exp.id === id) || null;
  },

  save(exp) {
    const data = readData();
    const index = data.expeditions.findIndex(item => item.id === exp.id);

    if (index !== -1) {
      data.expeditions[index] = exp;
    } else {
      data.expeditions.push(exp);
    }

    writeData(data);
  },

  all() {
    return readData().expeditions;
  },

  remove(id) {
    const data = readData();
    data.expeditions = data.expeditions.filter(exp => exp.id !== id);
    writeData(data);
  }
};
