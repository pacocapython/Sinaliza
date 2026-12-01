export class DuplicateEmailError extends Error {
  constructor() {
    super('E-mail já cadastrado');
    this.name = 'DuplicateEmailError';
  }
}
