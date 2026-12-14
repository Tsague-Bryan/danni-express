const { Parametre } = require('../models');

const TARIFS_DEFAUT = {
  standard: 1500,
  express: 2500,
  ramassage: 1000,
  expedition: 3500,
  zones: {
    'Douala': 1500,
    'Yaoundé': 3500,
    'Bafoussam': 4000,
  },
};

async function lireTarifs() {
  try {
    const param = await Parametre.findOne({ where: { cle: 'grille_tarifs' } });
    if (param && param.valeur) {
      try {
        return JSON.parse(param.valeur);
      } catch (e) {
        return TARIFS_DEFAUT;
      }
    }
    return TARIFS_DEFAUT;
  } catch (err) {
    return TARIFS_DEFAUT;
  }
}

module.exports = {
  lireTarifs,
  TARIFS_DEFAUT,
};
