import Link from 'next/link'
import { LegalSection } from '../../layout/LegalPage'
import { CONTACT_EMAIL, MEDIATOR, SUPPORT_EMAIL } from '../contacts'
import { SALES_TERMS } from './terms'

// Condiciones de las ventas entre miembros — traducción al español; prevalece el texto francés.
const T = SALES_TERMS

export default function EsBody() {
  return (
    <>
      <LegalSection title="1. Lo que hace Tiroir, y lo que no hace">
        <p>
          Tiroir permite a sus miembros vender sus objetos a otros miembros: precio fijo, ofertas,
          subastas. Cuando el vendedor lo ha activado, el comprador puede pagar en línea, en Tiroir.
        </p>
        <p>
          <strong>Tiroir no es el vendedor.</strong> El contrato de compraventa se celebra directamente entre
          el vendedor y el comprador. Tiroir es un intermediario: pone en contacto, cobra el pago por
          cuenta del vendedor, lo conserva hasta la recepción y después se lo abona. Tiroir no comprueba
          los objetos, su estado ni su autenticidad, y no los posee en ningún momento.
        </p>
        <p>
          Estas condiciones completan las{' '}
          <Link href="/cgu" legacyBehavior passHref><a>condiciones generales de uso</a></Link>.
          Se aplican a cada venta pagada en línea; al pagar o al activar los pagos en línea, las
          aceptas.
        </p>
      </LegalSection>

      <LegalSection title="2. Dos tipos de ventas">
        <p>En Tiroir, una venta es <strong>entre particulares</strong> o <strong>entre profesionales</strong>. Lo decide el vendedor: un vendedor que ha rellenado su ficha de facturación («Mis ventas») vende como profesional; sin ficha, vende como particular. La ficha de venta, la página de subasta y la vista previa del enlace lo indican.</p>
        <p><strong>Entre particulares.</strong> Un particular vende sus objetos personales, sin factura, a cualquier miembro. Un profesional (comerciante, artesano, revendedor habitual) no puede vender como particular para su actividad. Consecuencia importante para el comprador: entre particulares no se aplican las normas protectoras del derecho del consumo. En particular, <strong>no hay derecho de desistimiento de 14 días</strong> ni garantía legal de conformidad. Se aplica el Código Civil francés: el vendedor debe entregar el objeto descrito y responde de los vicios ocultos.</p>
        <p><strong>Entre profesionales, con factura.</strong> El vendedor actúa para su empresa, y solo empresas pueden hacerle una oferta, pujar o pagar: el comprador declara la empresa para la que compra (razón social, país, SIRET o número de registro, NIF-IVA si lo tiene) en su ficha de empresa, o usa su propia ficha de facturación. Cada venta pagada en línea genera una factura a nombre del vendedor, dirigida a la empresa compradora, y un reembolso, una factura rectificativa. Entre profesionales tampoco se aplica el derecho del consumo: no hay derecho de desistimiento; se aplican el Código Civil y el Código de Comercio franceses, incluida la garantía por vicios ocultos.</p>
        <p>En ambos casos, Tiroir añade su propia protección: el pago queda bloqueado hasta la recepción (sección 6).</p>
      </LegalSection>

      <LegalSection title="3. Quién puede vender y comprar">
        <p>
          Para pagar o recibir un pago en línea, necesitas una cuenta de Tiroir y ser mayor de edad. Para
          recibir pagos, el vendedor abre una cuenta de pago en <strong>Stripe</strong>, desde
          «Mis ventas»: Stripe verifica su identidad y sus datos bancarios, según sus propias
          condiciones (acuerdo de cuenta conectada de Stripe). Tiroir nunca tiene acceso a los números de
          tarjeta ni al IBAN completo: «Mis ventas» solo muestra el banco y los 4 últimos dígitos, leídos en Stripe.
        </p>
        <p>
          «Pagar» solo aparece si la cuenta de Stripe del vendedor está activa, para una venta en euros
          de entre {T.minEuros} € y {T.maxEuros.toLocaleString('es-ES')} €. Fuera de estos casos, la venta se
          paga en mano, directamente entre miembros, sin intervención de Tiroir.
        </p>
        <p>En una venta entre profesionales, el comprador debe además haber rellenado su ficha de empresa (o su ficha de facturación). Tiroir comprueba el formato de los números, no la existencia de la empresa: al rellenar su ficha, el miembro declara actuar por cuenta de esa empresa y responde de la exactitud de esos datos.</p>
      </LegalSection>

      <LegalSection title="4. Precio, envío y comisión">
        <ul>
          <li>
            <strong>El comprador paga</strong> el precio acordado (precio fijo, oferta aceptada o puja
            ganadora), más el envío si el objeto se manda por correo. No se añade ningún gasto.
          </li>
          <li>
            <strong>El envío</strong> lo fija el vendedor en su ficha de venta y se muestra antes del
            pago. Corresponde íntegramente al vendedor.
          </li>
          <li>
            <strong>La comisión de Tiroir</strong> es del {T.feePercent} % del precio, impuestos incluidos,
            y se descuenta de lo que recibe el vendedor. El envío no se incluye. Ejemplo: para una venta de
            3.000 €, Tiroir retiene 150 € y el vendedor recibe 2.850 €. Las comisiones de Stripe las paga
            Tiroir con cargo a su comisión. Se envía al vendedor una factura de la comisión.
          </li>
          <li>
            Si la venta se reembolsa, Tiroir no se queda <strong>ninguna comisión</strong>.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Pago">
        <p>
          El pago se realiza con tarjeta bancaria (o Apple Pay / Google Pay) en una página de pago
          segura de Stripe. Plazos para pagar:
        </p>
        <ul>
          <li>
            tras una oferta aceptada o una subasta ganada: <strong>{T.payHours} horas</strong>. Pasado ese plazo,
            la oferta deja de reservar el objeto; en una subasta, la venta se propone al siguiente
            miembro por encima del precio de reserva, que también tiene {T.payHours} horas;
          </li>
          <li>al precio fijo («Comprar ahora»): el objeto queda reservado {T.fixedPayHours} hora mientras se paga.</li>
        </ul>
        <p>
          Una vez recibido el pago, el objeto se marca como vendido, los dos miembros quedan en contacto en
          su mensajería y reciben un correo electrónico. En caso de envío, el vendedor recibe la dirección
          de entrega introducida por el comprador.
        </p>
      </LegalSection>

      <LegalSection title="6. Entrega, recepción y abono al vendedor">
        <ul>
          <li>
            <strong>En mano</strong>: los dos miembros acuerdan una cita en su mensajería. El vendedor
            tiene {T.handDays} días para entregar el objeto.
          </li>
          <li>
            <strong>Por correo</strong>: el vendedor envía el objeto en un plazo de {T.shipDays} días, bien
            embalado, preferiblemente con seguimiento.
          </li>
          <li>
            El vendedor indica en la página del pedido que ha entregado o enviado el objeto. Si no lo
            hace dentro del plazo, el comprador recibe un reembolso automático.
          </li>
          <li>
            <strong>Stripe conserva el pago</strong>, por cuenta del vendedor, hasta que el comprador
            confirma «He recibido el objeto». Si no hay confirmación ni se notifica ningún problema, se
            abona {T.releaseDays} días después de la entrega o el envío. El abono llega después a la
            cuenta bancaria del vendedor según el calendario de Stripe.
          </li>
          <li>
            El comprador solo confirma la recepción después de comprobar el objeto: una vez confirmada,
            el vendedor cobra y Tiroir ya no puede bloquear el pago.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="7. Reembolsos y problemas">
        <ul>
          <li>
            <strong>El vendedor puede reembolsar al comprador</strong> desde la página del pedido, mientras
            no haya cobrado (objeto no encontrado, dañado, acuerdo entre ambos). El reembolso es
            íntegro: precio y envío.
          </li>
          <li>
            <strong>El comprador puede notificar un problema</strong> (objeto no recibido, o que no
            corresponde al anuncio) antes del abono al vendedor. El pago queda entonces bloqueado. Tiroir
            examina los mensajes intercambiados y los elementos aportados por cada uno, y decide: abonar al
            vendedor o reembolsar al comprador. Tiroir responde
            por correo electrónico, en principio en un plazo de 7 días.
          </li>
          <li>
            El reembolso se hace en el medio de pago utilizado, por lo general en un plazo de 5 a 10 días
            según el banco. El objeto recibido debe entonces devolverse al vendedor si este lo pide, a su
            cargo salvo culpa del comprador.
          </li>
          <li>
            Si el comprador impugna el pago ante su banco, el abono se suspende hasta que se resuelva la
            impugnación. Una impugnación abusiva puede conllevar el cierre de la cuenta.
          </li>
          <li>
            La decisión de Tiroir no priva a nadie del derecho a acudir a los tribunales. Tras el abono,
            cualquier desacuerdo sobre el objeto se resuelve directamente entre vendedor y comprador.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="8. Lo que no se vende en Tiroir">
        <p>
          El vendedor se compromete a describir el objeto con honestidad (estado, defectos, fotos reales) y
          a ser su propietario. Están prohibidos, entre otros: falsificaciones y copias, objetos robados,
          armas y munición, drogas y medicamentos, animales, productos del tabaco y de vapeo, alcohol,
          objetos que contengan especies protegidas (marfil…), objetos de carácter de odio, contenidos para
          adultos, títulos de transporte, entradas de eventos revendidas por encima de su precio, tarjetas
          bancarias, cuentas o datos personales, y todo aquello cuya venta esté prohibida por la ley.
        </p>
        <p>
          Tiroir puede retirar una venta, bloquear un pago o cerrar una cuenta en caso de fraude, objeto
          prohibido o incumplimiento grave, tras informar al miembro de los motivos, salvo urgencia. Para
          notificar una venta: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      </LegalSection>

      <LegalSection title="9. Cómo se presentan las ventas">
        <p>
          Tiroir no clasifica las ventas ni vende ninguna promoción: una venta es visible para las
          personas a las que el vendedor envía su enlace. Las ofertas aparecen por orden de llegada; las
          pujas por importe y, a igual importe, por orden de llegada. Tiroir no tiene ningún vínculo
          de capital con los vendedores y solo se remunera mediante la comisión de la sección 4. No
          hay opiniones de clientes en Tiroir.
        </p>
      </LegalSection>

      <LegalSection title="10. Obligaciones fiscales de los vendedores">
        <p>
          Los ingresos obtenidos de ventas en línea deben, según el caso, declararse. La venta ocasional
          de tus propios objetos de segunda mano por lo general no tributa: la plusvalía de un bien
          mueble vendido por {T.taxExemptEuros.toLocaleString('es-ES')} € o menos está exenta
          (artículo 150 UA del code général des impôts). No ocurre lo mismo con una actividad de
          compraventa, ni con la venta de metales preciosos, joyas, objetos de arte, de colección o
          antigüedades, que tienen sus propias normas.
        </p>
        <p>
          Para más información:{' '}
          <a href="https://www.impots.gouv.fr" target="_blank" rel="noopener noreferrer">impots.gouv.fr</a>
          {' '}y{' '}
          <a href="https://www.urssaf.fr/accueil/particulier.html" target="_blank" rel="noopener noreferrer">urssaf.fr</a>.
          Esta información se recuerda al vendedor en cada venta (artículo 242 bis del code général des
          impôts).
        </p>
        <p>
          <strong>Declaración DAC7.</strong> Como cualquier plataforma, Tiroir debe declarar cada año a la
          administración tributaria a los vendedores que hayan realizado al menos {T.dac7Sales} ventas o más de{' '}
          {T.dac7Euros.toLocaleString('es-ES')} € de ventas en el año (artículo 1649 ter A del code général des
          impôts, directiva europea «DAC7»). Para ello, Tiroir obtiene de Stripe, o solicita al vendedor,
          su nombre, su fecha de nacimiento, su dirección, su número de identificación fiscal y su IBAN.
          Tiroir envía a cada vendedor afectado, antes del 31 de enero, un resumen de sus ventas y
          comisiones del año anterior, que también se transmite a la administración.
        </p>
        <p><strong>Vendedor profesional.</strong> Sus ventas forman parte de su actividad y se declaran con ella. Al rellenar su ficha de facturación, otorga mandato a Tiroir para emitir en su nombre y por su cuenta las facturas y facturas rectificativas de sus ventas pagadas en línea, con numeración continua; sigue siendo responsable de su contenido, del régimen de IVA elegido (franquicia, IVA, régimen del margen) y del pago del IVA que corresponda.</p>
      </LegalSection>

      <LegalSection title="11. Datos personales">
        <p>
          En una venta pagada en línea, cada parte ve el seudónimo de la otra; en caso de envío, el
          vendedor recibe además el nombre y la dirección de entrega del comprador, solo para esa
          venta. Stripe trata los datos de pago y
          de identidad como responsable independiente. El detalle, y los plazos de conservación, figuran en
          la{' '}
          <Link href="/privacy" legacyBehavior passHref><a>política de privacidad</a></Link>.
        </p>
      </LegalSection>

      <LegalSection title="12. Responsabilidad">
        <p>
          Tiroir responde de su servicio: el cobro, la conservación y el abono del pago tal como se
          describe aquí. No responde del objeto, de su descripción, de su conformidad, de su entrega ni
          de los compromisos adquiridos entre miembros, que corresponden al vendedor y al comprador. El
          transporte es responsabilidad del vendedor hasta la entrega.
        </p>
      </LegalSection>

      <LegalSection title="13. Reclamaciones y mediación">
        <p>
          Para cualquier reclamación sobre el servicio de Tiroir:{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Si la respuesta no te satisface, puedes
          recurrir gratuitamente a un mediador de consumo
          {MEDIATOR ? <>: {MEDIATOR.name}, <a href={MEDIATOR.url} target="_blank" rel="noopener noreferrer">{MEDIATOR.url.replace(/^https?:\/\//, '')}</a>.</> : '.'}
        </p>
        <p>La mediación de consumo está reservada a los consumidores: no se aplica a las ventas entre profesionales, en las que un desacuerdo se resuelve de forma amistosa con Tiroir y, después, ante los tribunales competentes.</p>
      </LegalSection>

      <LegalSection title="14. Modificaciones y derecho aplicable">
        <p>
          Tiroir puede modificar estas condiciones; los cambios importantes se anuncian con al menos 30
          días de antelación. Una venta en curso sigue rigiéndose por las condiciones vigentes en el
          momento del pago. Estas condiciones se rigen por el derecho francés, sin perjuicio de las normas
          de protección del país de residencia del consumidor.
        </p>
      </LegalSection>

      <LegalSection title="Contacto">
        <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      </LegalSection>
    </>
  )
}
