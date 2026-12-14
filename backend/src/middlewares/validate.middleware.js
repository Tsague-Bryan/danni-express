const { body, validationResult } = require('express-validator');

function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0].msg });
  }
  next();
}

const inscriptionRules = [
  body('nom').trim().notEmpty().withMessage('Le nom est obligatoire.').isLength({ max: 150 }),
  body('email').isEmail().withMessage('Adresse email invalide.').normalizeEmail(),
  body('mot_de_passe')
    .isLength({ min: 8 })
    .withMessage('Le mot de passe doit contenir au moins 8 caractères.'),
  body('telephone').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 50 }),
  handleValidation,
];

const loginRules = [
  body().custom((_, { req }) => {
    const email = req.body.email || req.body.identifier;
    const password = req.body.password || req.body.mot_de_passe;
    if (!email || !password) {
      throw new Error('Veuillez fournir un email et un mot de passe.');
    }
    return true;
  }),
  handleValidation,
];

const demandeClientRules = [
  body('expediteur_nom').trim().notEmpty().withMessage("Le nom de l'expéditeur est obligatoire."),
  body('expediteur_tel').trim().notEmpty().withMessage("Le téléphone de l'expéditeur est obligatoire."),
  body('destinataire_nom').optional({ checkFalsy: true }).trim().isLength({ max: 150 }),
  body('destinataire_tel').optional({ checkFalsy: true }).trim().isLength({ max: 50 }),
  handleValidation,
];

const retraitRules = [
  body('montant').isFloat({ gt: 0 }).withMessage('Le montant du retrait doit être supérieur à zéro.'),
  handleValidation,
];

module.exports = {
  handleValidation,
  inscriptionRules,
  loginRules,
  demandeClientRules,
  retraitRules,
};
