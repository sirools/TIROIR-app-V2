import { LegalSection } from '../../layout/LegalPage'
import { PRIVACY_EMAIL as CONTACT_EMAIL } from '../contacts'

// Politique de confidentialité — traduction espagnole (la version française fait foi).
export default function EsBody() {
  return (
    <>
      <LegalSection title="1. Acerca de TiROiR">
        <p>TiROiR es una aplicación móvil de gestión de inventario personal. Le permite fotografiar sus objetos, crear fichas enriquecidas por la IA y encontrarlos fácilmente.</p>
        <p>Esta política describe cómo recopilamos, utilizamos y protegemos sus datos personales de conformidad con el Reglamento General de Protección de Datos (RGPD) y la legislación francesa aplicable.</p>
      </LegalSection>

      <LegalSection title="2. Datos recopilados">
        <p>Solo recopilamos los datos necesarios para el correcto funcionamiento del servicio:</p>
        <ul>
          <li>Dirección de correo electrónico y contraseña (autenticación)</li>
          <li>Fotos e imágenes que usted sube</li>
          <li>Información sobre sus objetos (título, descripción, estado, ubicación, atributos)</li>
          <li>Datos de navegación anonimizados (uso de las funcionalidades)</li>
        </ul>
      </LegalSection>

      <LegalSection title="3. Uso de los datos">
        <p>Sus datos se utilizan exclusivamente para:</p>
        <ul>
          <li>Proporcionar y mejorar las funcionalidades de la aplicación</li>
          <li>Generar descripciones de objetos mediante nuestra IA (tratamiento únicamente a petición)</li>
          <li>Permitirle compartir selecciones de objetos mediante enlaces públicos</li>
          <li>Enviarle comunicaciones esenciales (seguridad, modificaciones de las CGU)</li>
        </ul>
        <p><strong>Nunca vendemos sus datos a terceros.</strong></p>
      </LegalSection>

      <LegalSection title="4. Almacenamiento y seguridad">
        <p>Sus datos se almacenan en servidores seguros operados por Supabase (Unión Europea). Las imágenes se cifran en reposo y en tránsito. Los accesos están protegidos por políticas de seguridad a nivel de fila (Row Level Security).</p>
        <p>Los enlaces públicos para compartir solo muestran la información que usted ha elegido compartir expresamente.</p>
      </LegalSection>

      <LegalSection title="5. Conservación de los datos">
        <p>Sus datos se conservan mientras su cuenta esté activa. Puede solicitar la eliminación completa de su cuenta y de todos sus datos contactándonos por correo electrónico.</p>
        <p>Los enlaces para compartir caducados se eliminan automáticamente después de 90 días.</p>
      </LegalSection>

      <LegalSection title="6. Sus derechos (RGPD)">
        <p>De conformidad con el RGPD, usted dispone de los siguientes derechos:</p>
        <ul>
          <li>Derecho de acceso a sus datos</li>
          <li>Derecho de rectificación</li>
          <li>Derecho de supresión («derecho al olvido»)</li>
          <li>Derecho a la portabilidad de los datos</li>
          <li>Derecho de oposición al tratamiento</li>
        </ul>
        <p>Para ejercer estos derechos, contáctenos en <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
      </LegalSection>

      <LegalSection title="7. Cookies y rastreadores">
        <p>La aplicación móvil no utiliza cookies. La versión web utiliza únicamente cookies técnicas estrictamente necesarias para el funcionamiento de la autenticación. No se instala ninguna cookie publicitaria ni de seguimiento de terceros.</p>
      </LegalSection>

      <LegalSection title="8. Servicios de terceros">
        <p>Utilizamos los siguientes servicios:</p>
        <ul>
          <li>Supabase — base de datos y autenticación (UE)</li>
          <li>Anthropic Claude — análisis de imágenes y estimación de valor (tratamiento únicamente a petición)</li>
          <li>Google Gemini — retoque de fotos y creación de miniaturas (tratamiento únicamente cuando usted utiliza estas funciones)</li>
          <li>Expo / React Native — framework móvil de código abierto</li>
        </ul>
        <p>Cada servicio está vinculado por un contrato de encargo del tratamiento conforme al RGPD.</p>
      </LegalSection>

      <LegalSection title="9. Venta en otras plataformas (eBay, Nextdoor)">
        <p>Esta función es opcional: no se transmite nada mientras no la utilice.</p>
        <p><strong>eBay.</strong> Cuando vincula su cuenta de eBay, eBay entrega a TiROiR unos tokens de acceso que le permiten publicar anuncios en su nombre. Nunca recibimos su contraseña de eBay. Conservamos:</p>
        <ul>
          <li>esos tokens, cifrados (AES-256) antes de guardarse, y su fecha de caducidad;</li>
          <li>los identificadores de sus políticas de vendedor de eBay (pago, devolución, envío);</li>
          <li>la ciudad y el código postal de envío que indique;</li>
          <li>el historial de sus anuncios: plataforma, formato, precio, estado, enlace y el detalle de cualquier error devuelto por eBay.</li>
        </ul>
        <p>Cuando publica, enviamos a eBay el título, la descripción, el estado, las características del objeto (nunca su número de serie, su precio de compra ni su ubicación) y sus fotos, mediante enlaces válidos durante 7 días.</p>
        <p>Finalidad: publicar los anuncios que solicita. Base jurídica: la ejecución del servicio que ha elegido utilizar (artículo 6.1.b del RGPD).</p>
        <p>Conservación: los tokens se borran en cuanto desvincula su cuenta de eBay en TiROiR, o al suprimir su cuenta de TiROiR. También puede retirar este acceso desde los ajustes de su cuenta de eBay. El historial de anuncios se borra junto con la ficha del objeto. Los anuncios ya publicados permanecen en eBay, que los trata según su propia política de privacidad.</p>
        <p><strong>Nextdoor.</strong> El botón «Compartir en Nextdoor» abre el sitio de Nextdoor con un texto ya rellenado (título, precio, breve descripción, enlace). TiROiR no envía nada a Nextdoor ni recibe ningún dato de su cuenta de Nextdoor; solo anotamos que ha abierto el uso compartido.</p>
      </LegalSection>

      <LegalSection title="10. Mensajería, ofertas y ventas entre miembros">
        <p>Cuando escribe a un vendedor o le hace una oferta (ficha de venta, subasta), el intercambio pasa por la mensajería privada de TiROiR. Si no tiene cuenta, le pedimos un seudónimo y una dirección de correo electrónico.</p>
        <ul>
          <li>Su dirección de correo <strong>nunca se muestra al vendedor</strong> ni a ningún otro usuario: solo ve su seudónimo. Se cifra (AES-256) antes de guardarse.</li>
          <li>Solo sirve para confirmar que es suya, enviarle una copia de su oferta y avisarle de las respuestas, a través de nuestro proveedor de envío de correos (Resend).</li>
          <li>Los mensajes se guardan cifrados. Los correos de aviso indican el seudónimo de la otra parte, el título del objeto, el importe de una oferta y un enlace, nunca el texto de los mensajes.</li>
          <li>Conservamos el importe de las ofertas y su resultado (aceptada, rechazada, contraoferta), y una huella de la dirección IP para limitar los abusos.</li>
          <li>En las subastas, los participantes ven el nombre y la foto de perfil de cada pujador, y el importe de cada puja. El vendedor recibe un correo con las nuevas pujas y un pujador cuando lo superan; al final, el ganador y el vendedor quedan en contacto en la mensajería, y cada uno recibe un correo con el seudónimo del otro.</li>
        </ul>
        <p>Finalidad: poner en contacto a comprador y vendedor. Base jurídica: la ejecución del servicio que usted solicita (artículo 6.1.b del RGPD) y, para la lucha contra los abusos, nuestro interés legítimo (artículo 6.1.f).</p>
        <p>Conservación: una conversación, sus ofertas y la dirección de un invitado se eliminan 12 meses después del último mensaje; un mensaje nunca confirmado, a los 30 días. Cada persona puede eliminar una conversación de su mensajería en cualquier momento.</p>
        <p>Salvo pago en línea (sección 10 bis), TiROiR no interviene ni en el pago ni en la entrega del objeto, que se hacen directamente entre comprador y vendedor.</p>
      </LegalSection>

      <LegalSection title="10 bis. Ventas pagadas en línea">
        <p>Cuando un vendedor ha activado los pagos en línea, el comprador puede pagar en TiROiR (consulte las <a href="/conditions-ventes">condiciones de las ventas</a>). El pago lo gestiona <strong>Stripe</strong>, que actúa como responsable del tratamiento independiente para los datos de la tarjeta, la lucha contra el fraude y la verificación de identidad de los vendedores, según su propia política de privacidad. TiROiR nunca ve los números de tarjeta ni el IBAN.</p>
        <ul>
          <li><strong>Comprador</strong>: conservamos el pedido (objeto, importes, fechas, etapas) y, para un envío postal, el nombre y la dirección de entrega introducidos en Stripe. Esta dirección solo se muestra al vendedor de ese pedido y se elimina 90 días después del final de la venta (abono o reembolso).</li>
          <li><strong>Vendedor</strong>: Stripe recoge su identidad, su fecha de nacimiento, su dirección y sus datos bancarios; TiROiR solo conserva el identificador de su cuenta de Stripe y su estado (activa o no).</li>
          <li><strong>Problema notificado</strong>: TiROiR lee el motivo y el mensaje del comprador para resolver, y después los conserva junto con el pedido.</li>
          <li><strong>Declaración fiscal (DAC7)</strong>: para los vendedores que superan 30 ventas o 2.000 € en el año, TiROiR obtiene de Stripe o solicita el nombre, la fecha de nacimiento, la dirección, el número de identificación fiscal y el IBAN, y los transmite a la administración tributaria francesa, que puede intercambiarlos con los demás Estados de la Unión Europea.</li>
        </ul>
        <p>Finalidades y bases jurídicas: ejecutar la venta y el pago (artículo 6.1.b del RGPD); obligaciones legales contables y fiscales (artículo 6.1.c); lucha contra el fraude (interés legítimo, artículo 6.1.f).</p>
        <p>Conservación: los pedidos y las facturas, 10 años (obligación contable); los datos DAC7, 10 años después del año declarado (artículo L102 AG del livre des procédures fiscales); la dirección de entrega, 90 días después del final de la venta.</p>
      </LegalSection>

      <LegalSection title="10 ter. Ventas entre profesionales">
        <p>Un vendedor que rellena su ficha de facturación vende como profesional, con factura (consulte las <a href="/conditions-ventes">condiciones de las ventas</a>). Solo empresas pueden entonces hacerle una oferta, pujar o pagar; no es posible una oferta sin cuenta.</p>
        <ul>
        <li><strong>Ficha de facturación del vendedor</strong>: razón social, dirección, país, SIRET, NIF-IVA si lo tiene, régimen de IVA y prefijo de las facturas.</li>
        <li><strong>Ficha de empresa del comprador</strong>: razón social, país, SIRET o número de registro, NIF-IVA si lo tiene. Comprobamos el formato de los números; no consultamos ningún registro.</li>
        <li>Estos datos figuran en las facturas y facturas rectificativas: los del vendedor los ve el comprador, y los del comprador, el vendedor, solo para las ventas cerradas entre ellos.</li>
        <li><strong>Cuenta bancaria de cobro</strong>: permanece en Stripe. Para mostrársela al vendedor en «Mis ventas», leemos en Stripe el nombre del banco y los 4 últimos dígitos del IBAN, sin guardarlos.</li>
        </ul>
        <p>Finalidades y bases jurídicas: reservar las ventas profesionales a empresas y emitir las facturas (ejecución del servicio, artículo 6.1.b del RGPD; obligaciones contables y fiscales, artículo 6.1.c).</p>
        <p>Conservación: las fichas, mientras exista la cuenta (puede modificarlas en cualquier momento y se borran con la cuenta); las facturas y facturas rectificativas que las recogen, 10 años (obligación contable).</p>
      </LegalSection>

      <LegalSection title="11. Menores">
        <p>TiROiR no está destinado a personas menores de 13 años. No recopilamos a sabiendas datos personales de niños.</p>
      </LegalSection>

      <LegalSection title="12. Modificaciones">
        <p>Cualquier modificación sustancial de esta política le será notificada por correo electrónico y en la aplicación al menos 30 días antes de su entrada en vigor.</p>
      </LegalSection>

      <LegalSection title="Contacto">
        <p>Para cualquier pregunta relativa a esta política o a sus datos personales:</p>
        <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      </LegalSection>
    </>
  )
}
