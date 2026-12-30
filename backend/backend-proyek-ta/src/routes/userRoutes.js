const express = require('express');
const {
  getUsers,
  createUser,
  updateUser,
  updateUserStatus,
  resetUserPassword,
} = require('../controllers/userController');
const authMiddleware = require('../middlewares/authMiddleware');
const roleMiddleware = require('../middlewares/roleMiddleware');

const router = express.Router();

// Seluruh endpoint manajemen user eksklusif untuk Owner
router.use(authMiddleware, roleMiddleware(['owner']));

router.get('/', getUsers);
router.post('/', createUser);
router.put('/:id', updateUser);
router.patch('/:id/status', updateUserStatus);
router.patch('/:id/reset-password', resetUserPassword);

module.exports = router;
