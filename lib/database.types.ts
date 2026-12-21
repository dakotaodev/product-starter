// Bootstrap snapshot. Replace via pnpm db:types after changing migrations.
type Table<T,I=T>={Row:T;Insert:I;Update:Partial<I>;Relationships:[]}
type Membership={user_id:string;organization_id:string}
type Note={id:string;organization_id:string;title:string;created_at:string}
export type Database={public:{
 Tables:{memberships:Table<Membership>;notes:Table<Note,Pick<Note,'title'|'organization_id'>&Partial<Note>>}
 Views:Record<never,never>;Functions:Record<never,never>;Enums:Record<never,never>;CompositeTypes:Record<never,never>
}}
