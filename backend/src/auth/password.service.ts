import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

// Small abstraction so the rest of the codebase never calls a hashing
// library directly or compares passwords manually.
@Injectable()
export class PasswordService {
  hash(plainTextPassword: string): Promise<string> {
    return argon2.hash(plainTextPassword);
  }

  verify(hash: string, plainTextPassword: string): Promise<boolean> {
    return argon2.verify(hash, plainTextPassword);
  }
}
