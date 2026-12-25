import { PostgrestError } from '@supabase/supabase-js';

/**
 * Base Repository Implementation
 * Handles common database operations with proper error handling
 */
export abstract class BaseRepositoryImpl {
  /**
   * Handle database errors with proper transformation
   */
  protected handleError(error: PostgrestError, operation: string): never {
    console.error(`Database error in ${operation}:`, error);

    // Transform common database errors to user-friendly messages
    switch (error.code) {
      case '23505': // Unique constraint violation
        throw new Error('This record already exists');
      case '23503': // Foreign key constraint violation
        throw new Error('Referenced record does not exist');
      case '23502': // Not null constraint violation
        throw new Error('Required field is missing');
      case 'PGRST116': // Row not found
        throw new Error('Record not found');
      default:
        throw new Error(`Database operation failed: ${error.message}`);
    }
  }

  /**
   * Execute a query with error handling
   */
  protected async executeQuery<R>(
    queryFn: () => PromiseLike<{ data: R | null; error: PostgrestError | null }>,
    operation: string
  ): Promise<R> {
    const { data, error } = await queryFn();

    if (error) {
      this.handleError(error, operation);
    }

    if (data === null) {
      throw new Error('No data returned from database');
    }

    return data;
  }
}

/**
 * Repository Factory
 * Creates repository instances with proper dependency injection
 */
export class RepositoryFactory {
  private static repositories = new Map<string, any>();

  static getRepository<T>(repositoryClass: new (...args: any[]) => T): T {
    const key = repositoryClass.name;

    if (!this.repositories.has(key)) {
      this.repositories.set(key, new repositoryClass());
    }

    return this.repositories.get(key);
  }

  static clearCache(): void {
    this.repositories.clear();
  }
}
