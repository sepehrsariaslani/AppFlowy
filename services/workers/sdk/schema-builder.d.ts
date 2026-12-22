export interface SchemaBuilder<T> {
  readonly __value?: T;
  describe(text:string):SchemaBuilder<T>;
  nullable():SchemaBuilder<T|null>;
  toJSON():Record<string,unknown>;
}
export type Infer<B> = B extends SchemaBuilder<infer T> ? T : never;
type Shape = Record<string,SchemaBuilder<unknown>>;
type InferShape<P extends Shape> = { [K in keyof P]:Infer<P[K]> };
export const j:{
  object<P extends Shape>(properties:P):SchemaBuilder<InferShape<P>>;
  array<T>(item:SchemaBuilder<T>,options?:{minItems?:number;maxItems?:number}):SchemaBuilder<T[]>;
  string():SchemaBuilder<string>;
  number():SchemaBuilder<number>;
  integer():SchemaBuilder<number>;
  boolean():SchemaBuilder<boolean>;
  enum<T extends string|number>(...values:T[]):SchemaBuilder<T>;
  anyOf<T extends readonly SchemaBuilder<unknown>[]>(...values:T):SchemaBuilder<Infer<T[number]>>;
  ref<T=unknown>(path:string):SchemaBuilder<T>;
  datetime():SchemaBuilder<string>;
  date():SchemaBuilder<string>;
  time():SchemaBuilder<string>;
  duration():SchemaBuilder<string>;
  email():SchemaBuilder<string>;
  hostname():SchemaBuilder<string>;
  ipv4():SchemaBuilder<string>;
  ipv6():SchemaBuilder<string>;
  uuid():SchemaBuilder<string>;
  uri():SchemaBuilder<string>;
};
